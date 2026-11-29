import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ApplicationStatus,
  DeploymentRequestStatus,
  DeploymentStatus,
  EligibilityStatus,
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { buildPaginationMeta } from '../common/dto/pagination-query.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateApplicationDto } from './dto/create-application.dto';
import { DecideApplicationDto } from './dto/decide-application.dto';
import { ListApplicationsQueryDto } from './dto/list-applications-query.dto';

@Injectable()
export class ApplicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async submitApplication(
    dto: CreateApplicationDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    if (!actor.studentId) {
      throw new ForbiddenException({
        message: 'Only students can submit internship applications.',
        code: 'FORBIDDEN',
      });
    }

    const student = await this.prisma.student.findUnique({
      where: { id: actor.studentId },
      include: {
        eligibility: true,
        program: true,
        user: { select: { firstName: true, lastName: true } },
      },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student profile not found.',
        code: 'NOT_FOUND',
      });
    }

    if (student.eligibility?.status !== EligibilityStatus.ELIGIBLE) {
      throw new BadRequestException({
        message: 'You must complete all OJT requirements and achieve ELIGIBLE status before applying.',
        code: 'VALIDATION_ERROR',
      });
    }

    const activeDeployment = await this.prisma.deployment.findFirst({
      where: { studentId: student.id, status: DeploymentStatus.DEPLOYED },
    });

    if (activeDeployment) {
      throw new BadRequestException({
        message: 'You already have an active OJT deployment and cannot submit new applications.',
        code: 'VALIDATION_ERROR',
      });
    }

    const existingAcceptedOffer = await this.prisma.application.findFirst({
      where: {
        studentId: student.id,
        offerAcceptedAt: { not: null },
        deploymentRequestStatus: {
          in: [DeploymentRequestStatus.REQUESTED, DeploymentRequestStatus.DEPLOYED],
        },
      },
    });

    if (existingAcceptedOffer) {
      throw new BadRequestException({
        message: 'You have already accepted an internship offer awaiting deployment.',
        code: 'VALIDATION_ERROR',
      });
    }

    const company = await this.prisma.company.findFirst({
      where: {
        id: dto.companyId,
        deletedAt: null,
        isPublished: true,
        isActive: true,
      },
      include: {
        programs: { select: { programId: true } },
        supervisors: { select: { userId: true } },
      },
    });

    if (!company) {
      throw new NotFoundException({
        message: 'Target host company is not available for applications.',
        code: 'NOT_FOUND',
      });
    }

    if (
      company.programs.length > 0 &&
      !company.programs.some((cp) => cp.programId === student.programId)
    ) {
      throw new BadRequestException({
        message: `${company.name} is not accepting applicants from the ${student.program.code} program.`,
        code: 'VALIDATION_ERROR',
      });
    }

    if (company.occupiedSlots >= company.totalSlots) {
      throw new BadRequestException({
        message: `${company.name} currently has no available internship slots.`,
        code: 'VALIDATION_ERROR',
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const application = await tx.application.create({
          data: {
            studentId: student.id,
            companyId: company.id,
            status: ApplicationStatus.PENDING,
            deploymentRequestStatus: DeploymentRequestStatus.NOT_REQUESTED,
            resumeStorageKey: dto.resumeStorageKey,
            resumeFileName: dto.resumeFileName,
            resumeMimeType: dto.resumeMimeType,
            resumeSizeBytes: dto.resumeSizeBytes,
            coverLetter: dto.coverLetter,
            history: {
              create: {
                fromStatus: null,
                toStatus: ApplicationStatus.PENDING,
                actorUserId: actor.id,
                notes: 'Student submitted internship application.',
              },
            },
          },
          include: {
            company: { select: { id: true, name: true, industry: true, city: true } },
            history: { orderBy: { createdAt: 'asc' } },
          },
        });

        await this.notificationsService.notifyManyIdempotent(
          company.supervisors.map((sup) => ({
            userId: sup.userId,
            type: NotificationType.APPLICATION_SUBMITTED,
            title: 'New Internship Application',
            message: `${student.user.firstName} ${student.user.lastName} (${student.program.code}) applied to ${company.name}.`,
            eventKey: `app_submitted:${application.id}:${sup.userId}`,
            link: '/supervisor/applications',
          })),
          tx,
        );

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'APPLICATION_SUBMITTED',
            entityType: 'Application',
            entityId: application.id,
            metadata: { studentId: student.id, companyId: company.id },
            ipAddress,
          },
        });

        return application;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: 'You have already applied to this host company.',
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async listApplications(query: ListApplicationsQueryDto, actor: AuthenticatedUser) {
    const { page, limit, status, deploymentRequestStatus, companyId, studentId } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.ApplicationWhereInput = {
      ...(status ? { status } : {}),
      ...(deploymentRequestStatus ? { deploymentRequestStatus } : {}),
      ...(actor.role === UserRole.STUDENT
        ? { studentId: actor.studentId }
        : actor.role === UserRole.SUPERVISOR
          ? { companyId: actor.supervisorCompanyId }
          : {
              ...(companyId ? { companyId } : {}),
              ...(studentId ? { studentId } : {}),
            }),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where,
        skip,
        take: limit,
        orderBy: { submittedAt: 'desc' },
        include: {
          student: {
            select: {
              id: true,
              studentNumber: true,
              section: true,
              yearLevel: true,
              user: { select: { firstName: true, lastName: true, email: true } },
              program: { select: { code: true, name: true } },
              eligibility: { select: { status: true, completionPercentage: true } },
            },
          },
          company: {
            select: {
              id: true,
              name: true,
              industry: true,
              city: true,
              totalSlots: true,
              occupiedSlots: true,
            },
          },
          deployment: {
            select: { id: true, status: true, startDate: true, endDate: true },
          },
        },
      }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getApplicationById(applicationId: string, actor: AuthenticatedUser) {
    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        student: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                middleName: true,
                email: true,
                contactNumber: true,
              },
            },
            program: true,
            eligibility: true,
          },
        },
        company: true,
        reviewedBySupervisor: {
          include: {
            user: { select: { firstName: true, lastName: true, email: true } },
          },
        },
        history: {
          orderBy: { createdAt: 'asc' },
          include: {
            actor: { select: { id: true, firstName: true, lastName: true, role: true } },
          },
        },
        deployment: true,
      },
    });

    if (!application) {
      throw new NotFoundException({
        message: 'Application not found.',
        code: 'NOT_FOUND',
      });
    }

    if (actor.role === UserRole.STUDENT && application.studentId !== actor.studentId) {
      throw new ForbiddenException({
        message: 'You do not have access to this application.',
        code: 'FORBIDDEN',
      });
    }

    if (
      actor.role === UserRole.SUPERVISOR &&
      application.companyId !== actor.supervisorCompanyId
    ) {
      throw new ForbiddenException({
        message: 'Supervisors can only view applications submitted to their company.',
        code: 'FORBIDDEN',
      });
    }

    return application;
  }

  async decideApplication(
    applicationId: string,
    dto: DecideApplicationDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    if (!actor.supervisorId || !actor.supervisorCompanyId) {
      throw new ForbiddenException({
        message: 'Only assigned company supervisors can review applications.',
        code: 'FORBIDDEN',
      });
    }

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        company: true,
        student: { select: { id: true, userId: true } },
      },
    });

    if (!application) {
      throw new NotFoundException({
        message: 'Application not found.',
        code: 'NOT_FOUND',
      });
    }

    if (application.companyId !== actor.supervisorCompanyId) {
      throw new ForbiddenException({
        message: 'You can only review applications for your assigned company.',
        code: 'FORBIDDEN',
      });
    }

    const reviewableStatuses: ApplicationStatus[] = [
      ApplicationStatus.PENDING,
      ApplicationStatus.UNDER_REVIEW,
    ];

    if (!reviewableStatuses.includes(application.status)) {
      throw new BadRequestException({
        message: `Cannot change decision on an application in '${application.status}' status.`,
        code: 'VALIDATION_ERROR',
      });
    }

    if (
      dto.status === ApplicationStatus.ACCEPTED &&
      application.company.occupiedSlots >= application.company.totalSlots
    ) {
      throw new BadRequestException({
        message: 'Cannot accept applicant because all internship slots at your company are occupied.',
        code: 'VALIDATION_ERROR',
      });
    }

    const isFinalDecision =
      dto.status === ApplicationStatus.ACCEPTED || dto.status === ApplicationStatus.REJECTED;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.application.update({
        where: { id: applicationId },
        data: {
          status: dto.status,
          ...(dto.supervisorNotes !== undefined ? { supervisorNotes: dto.supervisorNotes } : {}),
          reviewedBySupervisorId: actor.supervisorId,
          ...(isFinalDecision ? { decidedAt: new Date() } : {}),
          history: {
            create: {
              fromStatus: application.status,
              toStatus: dto.status,
              actorUserId: actor.id,
              notes: dto.supervisorNotes ?? `Supervisor updated status to ${dto.status}.`,
            },
          },
        },
        include: {
          student: {
            select: {
              id: true,
              studentNumber: true,
              user: { select: { firstName: true, lastName: true, email: true } },
            },
          },
          company: { select: { id: true, name: true } },
          history: { orderBy: { createdAt: 'asc' } },
        },
      });

      await this.notificationsService.notifyIdempotent(
        {
          userId: application.student.userId,
          type: NotificationType.APPLICATION_DECISION,
          title: `Application Update: ${application.company.name}`,
          message:
            dto.status === ApplicationStatus.ACCEPTED
              ? `Congratulations! ${application.company.name} accepted your application. Please accept the offer to proceed.`
              : `Your application at ${application.company.name} is now ${dto.status}.`,
          eventKey: `app_decision:${applicationId}:${dto.status}`,
          link: '/student/applications',
        },
        tx,
      );

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: `APPLICATION_${dto.status}`,
          entityType: 'Application',
          entityId: applicationId,
          metadata: {
            studentId: application.studentId,
            companyId: application.companyId,
            status: dto.status,
          },
          ipAddress,
        },
      });

      return updated;
    });
  }

  async acceptOffer(applicationId: string, actor: AuthenticatedUser, ipAddress?: string) {
    if (!actor.studentId) {
      throw new ForbiddenException({
        message: 'Only students can accept internship offers.',
        code: 'FORBIDDEN',
      });
    }

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
      include: {
        company: {
          include: { supervisors: { select: { userId: true } } },
        },
        student: {
          include: { user: { select: { firstName: true, lastName: true } } },
        },
      },
    });

    if (!application) {
      throw new NotFoundException({
        message: 'Application not found.',
        code: 'NOT_FOUND',
      });
    }

    if (application.studentId !== actor.studentId) {
      throw new ForbiddenException({
        message: 'You can only accept offers on your own applications.',
        code: 'FORBIDDEN',
      });
    }

    if (application.status !== ApplicationStatus.ACCEPTED) {
      throw new BadRequestException({
        message: 'Only ACCEPTED applications can have their offer accepted.',
        code: 'VALIDATION_ERROR',
      });
    }

    if (application.offerAcceptedAt) {
      throw new BadRequestException({
        message: 'You have already accepted this internship offer.',
        code: 'VALIDATION_ERROR',
      });
    }

    const otherAccepted = await this.prisma.application.findFirst({
      where: {
        studentId: actor.studentId,
        id: { not: applicationId },
        offerAcceptedAt: { not: null },
        deploymentRequestStatus: {
          in: [DeploymentRequestStatus.REQUESTED, DeploymentRequestStatus.DEPLOYED],
        },
      },
    });

    if (otherAccepted) {
      throw new BadRequestException({
        message: 'You have already accepted another internship offer.',
        code: 'VALIDATION_ERROR',
      });
    }

    if (application.company.occupiedSlots >= application.company.totalSlots) {
      throw new BadRequestException({
        message: 'Sorry, this company no longer has available internship slots.',
        code: 'VALIDATION_ERROR',
      });
    }

    const coordinators = await this.prisma.user.findMany({
      where: { role: UserRole.COORDINATOR, isActive: true },
      select: { id: true },
    });

    return this.prisma.$transaction(async (tx) => {
      const accepted = await tx.application.update({
        where: { id: applicationId },
        data: {
          offerAcceptedAt: new Date(),
          deploymentRequestStatus: DeploymentRequestStatus.REQUESTED,
          history: {
            create: {
              fromStatus: ApplicationStatus.ACCEPTED,
              toStatus: ApplicationStatus.ACCEPTED,
              actorUserId: actor.id,
              notes: 'Student accepted internship offer and requested coordinator deployment.',
            },
          },
        },
        include: {
          company: { select: { id: true, name: true } },
          history: { orderBy: { createdAt: 'asc' } },
        },
      });

      const otherOpenApps = await tx.application.findMany({
        where: {
          studentId: actor.studentId!,
          id: { not: applicationId },
          status: { in: [ApplicationStatus.PENDING, ApplicationStatus.UNDER_REVIEW] },
        },
        select: { id: true, status: true },
      });

      for (const other of otherOpenApps) {
        await tx.application.update({
          where: { id: other.id },
          data: {
            status: ApplicationStatus.CANCELLED,
            history: {
              create: {
                fromStatus: other.status,
                toStatus: ApplicationStatus.CANCELLED,
                actorUserId: actor.id,
                notes: 'Automatically cancelled after student accepted another internship offer.',
              },
            },
          },
        });
      }

      const recipientIds = Array.from(
        new Set([
          ...coordinators.map((c) => c.id),
          ...application.company.supervisors.map((s) => s.userId),
        ]),
      );

      await this.notificationsService.notifyManyIdempotent(
        recipientIds.map((uid) => ({
          userId: uid,
          type: NotificationType.OFFER_ACCEPTED,
          title: 'Internship Offer Accepted',
          message: `${application.student.user.firstName} ${application.student.user.lastName} accepted the offer at ${application.company.name} and awaits deployment confirmation.`,
          eventKey: `offer_accepted:${applicationId}:${uid}`,
          link: '/coordinator/deployments',
        })),
        tx,
      );

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'OFFER_ACCEPTED',
          entityType: 'Application',
          entityId: applicationId,
          metadata: { studentId: actor.studentId, companyId: application.companyId },
          ipAddress,
        },
      });

      return accepted;
    });
  }

  async cancelApplication(applicationId: string, actor: AuthenticatedUser, ipAddress?: string) {
    if (!actor.studentId) {
      throw new ForbiddenException({
        message: 'Only students can cancel their applications.',
        code: 'FORBIDDEN',
      });
    }

    const application = await this.prisma.application.findUnique({
      where: { id: applicationId },
    });

    if (!application) {
      throw new NotFoundException({
        message: 'Application not found.',
        code: 'NOT_FOUND',
      });
    }

    if (application.studentId !== actor.studentId) {
      throw new ForbiddenException({
        message: 'You can only cancel your own applications.',
        code: 'FORBIDDEN',
      });
    }

    const cancellableStatuses: ApplicationStatus[] = [
      ApplicationStatus.PENDING,
      ApplicationStatus.UNDER_REVIEW,
    ];

    if (!cancellableStatuses.includes(application.status)) {
      throw new BadRequestException({
        message: `Cannot cancel an application in '${application.status}' status.`,
        code: 'VALIDATION_ERROR',
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const cancelled = await tx.application.update({
        where: { id: applicationId },
        data: {
          status: ApplicationStatus.CANCELLED,
          history: {
            create: {
              fromStatus: application.status,
              toStatus: ApplicationStatus.CANCELLED,
              actorUserId: actor.id,
              notes: 'Application withdrawn by student.',
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'APPLICATION_CANCELLED',
          entityType: 'Application',
          entityId: applicationId,
          ipAddress,
        },
      });

      return cancelled;
    });
  }
}