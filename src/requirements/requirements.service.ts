import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationType, RequirementVerificationStatus } from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { EligibilityService } from '../eligibility/eligibility.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { ReviewRequirementDto } from './dto/review-requirement.dto';
import { SubmitRequirementDto } from './dto/submit-requirement.dto';

@Injectable()
export class RequirementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly eligibilityService: EligibilityService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async listDefinitions() {
    return this.prisma.requirementDefinition.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async getChecklistForStudent(studentId: string) {
    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
      include: {
        eligibility: true,
        requirements: {
          include: { requirement: true },
          orderBy: { requirement: { sortOrder: 'asc' } },
        },
      },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student record not found.',
        code: 'NOT_FOUND',
      });
    }

    return {
      studentId: student.id,
      studentNumber: student.studentNumber,
      eligibility: student.eligibility,
      items: student.requirements,
    };
  }

  async submitRequirement(
    requirementId: string,
    dto: SubmitRequirementDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    if (!actor.studentId) {
      throw new ForbiddenException({
        message: 'Only students can submit OJT requirements.',
        code: 'FORBIDDEN',
      });
    }

    const definition = await this.prisma.requirementDefinition.findFirst({
      where: { id: requirementId, isActive: true },
    });

    if (!definition) {
      throw new NotFoundException({
        message: 'Requirement definition not found or inactive.',
        code: 'NOT_FOUND',
      });
    }

    const existing = await this.prisma.studentRequirement.findUnique({
      where: {
        studentId_requirementId: {
          studentId: actor.studentId,
          requirementId,
        },
      },
    });

    if (existing && existing.status === RequirementVerificationStatus.VERIFIED) {
      throw new BadRequestException({
        message: 'This requirement has already been verified and cannot be overwritten.',
        code: 'VALIDATION_ERROR',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const submission = await tx.studentRequirement.upsert({
        where: {
          studentId_requirementId: {
            studentId: actor.studentId!,
            requirementId,
          },
        },
        update: {
          status: RequirementVerificationStatus.SUBMITTED,
          fileUrl: dto.fileUrl,
          filePublicId: dto.filePublicId,
          fileName: dto.fileName,
          mimeType: dto.mimeType,
          fileSizeBytes: dto.fileSizeBytes,
          remarks: dto.remarks,
          rejectionReason: null,
          submittedAt: new Date(),
          reviewedAt: null,
          reviewedByUserId: null,
        },
        create: {
          studentId: actor.studentId!,
          requirementId,
          status: RequirementVerificationStatus.SUBMITTED,
          fileUrl: dto.fileUrl,
          filePublicId: dto.filePublicId,
          fileName: dto.fileName,
          mimeType: dto.mimeType,
          fileSizeBytes: dto.fileSizeBytes,
          remarks: dto.remarks,
          submittedAt: new Date(),
        },
        include: { requirement: true },
      });

      const eligibility = await this.eligibilityService.recalculateForStudent(
        actor.studentId!,
        tx,
      );

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'REQUIREMENT_SUBMITTED',
          entityType: 'StudentRequirement',
          entityId: submission.id,
          metadata: {
            studentId: actor.studentId,
            requirementCode: definition.code,
            fileName: dto.fileName,
          },
          ipAddress,
        },
      });

      return { submission, eligibility };
    });
  }

  async reviewSubmission(
    studentRequirementId: string,
    dto: ReviewRequirementDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const requiresReason =
      dto.status === RequirementVerificationStatus.REJECTED ||
      dto.status === RequirementVerificationStatus.NEEDS_REVISION;

    if (requiresReason && !dto.rejectionReason) {
      throw new BadRequestException({
        message: 'rejectionReason is required when rejecting or requesting revision on a submission.',
        code: 'VALIDATION_ERROR',
      });
    }

    const existing = await this.prisma.studentRequirement.findUnique({
      where: { id: studentRequirementId },
      include: {
        requirement: true,
        student: { select: { id: true, userId: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException({
        message: 'Student requirement record not found.',
        code: 'NOT_FOUND',
      });
    }

    if (existing.status === RequirementVerificationStatus.PENDING) {
      throw new BadRequestException({
        message: 'Cannot review a requirement that has not been submitted yet.',
        code: 'VALIDATION_ERROR',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.studentRequirement.update({
        where: { id: studentRequirementId },
        data: {
          status: dto.status,
          rejectionReason: requiresReason ? dto.rejectionReason : null,
          ...(dto.remarks !== undefined ? { remarks: dto.remarks } : {}),
          reviewedAt: new Date(),
          reviewedByUserId: actor.id,
        },
        include: { requirement: true },
      });

      const eligibility = await this.eligibilityService.recalculateForStudent(
        existing.studentId,
        tx,
      );

      await this.notificationsService.notifyIdempotent(
        {
          userId: existing.student.userId,
          type: NotificationType.REQUIREMENT_UPDATED,
          title: `${existing.requirement.title} (${dto.status})`,
          message:
            dto.status === RequirementVerificationStatus.VERIFIED
              ? `Your ${existing.requirement.title} requirement has been verified.`
              : `Your ${existing.requirement.title} status is now ${dto.status}.${dto.rejectionReason ? ` Reason: ${dto.rejectionReason}` : ''}`,
          eventKey: `req_review:${updated.id}:${dto.status}:${updated.updatedAt.getTime()}`,
          link: '/student/requirements',
        },
        tx,
      );

      if (eligibility.status === 'ELIGIBLE') {
        await this.notificationsService.notifyIdempotent(
          {
            userId: existing.student.userId,
            type: NotificationType.ELIGIBILITY_UPDATED,
            title: 'You are now OJT Eligible!',
            message: 'All required documents are verified. You may now apply to partner host companies.',
            eventKey: `eligibility_eligible:${existing.studentId}`,
            link: '/student/companies',
          },
          tx,
        );
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `REQUIREMENT_${dto.status}`,
          entityType: 'StudentRequirement',
          entityId: updated.id,
          metadata: {
            studentId: existing.studentId,
            requirementCode: existing.requirement.code,
            status: dto.status,
            rejectionReason: dto.rejectionReason ?? null,
          },
          ipAddress,
        },
      });

      return { submission: updated, eligibility };
    });
  }
}