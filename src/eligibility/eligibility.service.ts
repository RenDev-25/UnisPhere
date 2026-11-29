import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  EligibilityStatus,
  Prisma,
  RequirementVerificationStatus,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { OverrideEligibilityDto } from './dto/override-eligibility.dto';

@Injectable()
export class EligibilityService {
  constructor(private readonly prisma: PrismaService) {}

  async getStudentEligibility(studentId: string, actor: AuthenticatedUser) {
    if (actor.role === UserRole.STUDENT && actor.studentId !== studentId) {
      throw new ForbiddenException({
        message: 'Students can only view their own eligibility status.',
        code: 'FORBIDDEN',
      });
    }

    const eligibility = await this.prisma.eligibility.findUnique({
      where: { studentId },
      include: {
        student: {
          select: {
            id: true,
            studentNumber: true,
            user: { select: { firstName: true, lastName: true, email: true } },
            program: { select: { code: true, name: true, requiredOjtHours: true } },
          },
        },
      },
    });

    if (!eligibility) {
      throw new NotFoundException({
        message: 'Eligibility record not found for student.',
        code: 'NOT_FOUND',
      });
    }

    return eligibility;
  }

  async recalculateForStudent(
    studentId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;

    const existing = await db.eligibility.findUnique({
      where: { studentId },
    });

    const requiredItems = await db.studentRequirement.findMany({
      where: {
        studentId,
        requirement: { isActive: true, isRequired: true },
      },
      select: { status: true },
    });

    const totalRequired = requiredItems.length;
    const verifiedCount = requiredItems.filter(
      (item) => item.status === RequirementVerificationStatus.VERIFIED,
    ).length;

    const hasRejected = requiredItems.some(
      (item) =>
        item.status === RequirementVerificationStatus.REJECTED ||
        item.status === RequirementVerificationStatus.NEEDS_REVISION,
    );

    const completionPercentage =
      totalRequired === 0 ? 100 : Math.round((verifiedCount / totalRequired) * 100);

    let computedStatus: EligibilityStatus = EligibilityStatus.PENDING;
    if (totalRequired > 0 && verifiedCount === totalRequired) {
      computedStatus = EligibilityStatus.ELIGIBLE;
    } else if (hasRejected) {
      computedStatus = EligibilityStatus.NOT_ELIGIBLE;
    }

    // Preserve manual coordinator override if reviewedById is already set and student hasn't completed 100%
    if (existing?.reviewedById && computedStatus !== EligibilityStatus.ELIGIBLE) {
      return db.eligibility.update({
        where: { studentId },
        data: {
          completionPercentage,
        },
      });
    }

    return db.eligibility.upsert({
      where: { studentId },
      update: {
        status: computedStatus,
        completionPercentage,
        reviewedAt: new Date(),
      },
      create: {
        studentId,
        status: computedStatus,
        completionPercentage,
        reviewedAt: new Date(),
      },
    });
  }

  async overrideEligibility(
    studentId: string,
    dto: OverrideEligibilityDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const student = await this.prisma.student.findUnique({ where: { id: studentId } });
    if (!student) {
      throw new NotFoundException({
        message: 'Student record not found.',
        code: 'NOT_FOUND',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const eligibility = await tx.eligibility.upsert({
        where: { studentId },
        update: {
          status: dto.status,
          remarks: dto.remarks,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
        create: {
          studentId,
          status: dto.status,
          completionPercentage: 0,
          remarks: dto.remarks,
          reviewedById: actor.id,
          reviewedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'ELIGIBILITY_OVERRIDDEN',
          entityType: 'Eligibility',
          entityId: eligibility.id,
          metadata: {
            studentId,
            status: dto.status,
            remarks: dto.remarks,
          },
          ipAddress,
        },
      });

      return eligibility;
    });
  }
}