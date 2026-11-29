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
  NotificationType,
  Prisma,
  UserRole,
} from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { buildPaginationMeta } from '../common/dto/pagination-query.dto';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { CompleteDeploymentDto } from './dto/complete-deployment.dto';
import { ConfirmDeploymentDto } from './dto/confirm-deployment.dto';
import { ListDeploymentsQueryDto } from './dto/list-deployments-query.dto';
import { UndeployStudentDto } from './dto/undeploy-student.dto';

@Injectable()
export class DeploymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
  ) {}

  async confirmDeployment(
    dto: ConfirmDeploymentDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (endDate <= startDate) {
      throw new BadRequestException({
        message: 'endDate must be later than startDate.',
        code: 'VALIDATION_ERROR',
      });
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const application = await tx.application.findUnique({
          where: { id: dto.applicationId },
          include: {
            company: { include: { supervisors: { select: { userId: true } } } },
            student: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
            deployment: true,
          },
        });

        if (!application) {
          throw new NotFoundException({
            message: 'Application not found.',
            code: 'NOT_FOUND',
          });
        }

        if (application.deployment) {
          throw new ConflictException({
            message: 'A deployment already exists for this application.',
            code: 'CONFLICT',
          });
        }

        if (
          application.status !== ApplicationStatus.ACCEPTED ||
          !application.offerAcceptedAt ||
          application.deploymentRequestStatus !== DeploymentRequestStatus.REQUESTED
        ) {
          throw new BadRequestException({
            message:
              'Application must be ACCEPTED with an accepted student offer (REQUESTED status) before deployment.',
            code: 'VALIDATION_ERROR',
          });
        }

        const existingActiveDeployment = await tx.deployment.findFirst({
          where: {
            studentId: application.studentId,
            status: DeploymentStatus.DEPLOYED,
          },
        });

        if (existingActiveDeployment) {
          throw new ConflictException({
            message: 'Student already has an active DEPLOYED assignment.',
            code: 'CONFLICT',
          });
        }

        if (application.company.occupiedSlots >= application.company.totalSlots) {
          throw new BadRequestException({
            message: `Cannot deploy student: ${application.company.name} has reached maximum slot capacity.`,
            code: 'VALIDATION_ERROR',
          });
        }

        const deployment = await tx.deployment.create({
          data: {
            applicationId: application.id,
            studentId: application.studentId,
            companyId: application.companyId,
            status: DeploymentStatus.DEPLOYED,
            startDate,
            endDate,
            confirmedById: actor.id,
          },
          include: {
            student: {
              select: {
                id: true,
                studentNumber: true,
                user: { select: { firstName: true, lastName: true, email: true } },
                program: { select: { code: true, name: true } },
              },
            },
            company: { select: { id: true, name: true, industry: true, city: true } },
          },
        });

        await tx.application.update({
          where: { id: application.id },
          data: {
            deploymentRequestStatus: DeploymentRequestStatus.DEPLOYED,
            ...(dto.coordinatorNotes !== undefined
              ? { coordinatorNotes: dto.coordinatorNotes }
              : {}),
          },
        });

        await tx.company.update({
          where: { id: application.companyId },
          data: {
            occupiedSlots: { increment: 1 },
          },
        });

        await this.notificationsService.notifyIdempotent(
          {
            userId: application.student.user.id,
            type: NotificationType.DEPLOYMENT_CONFIRMED,
            title: 'OJT Deployment Confirmed',
            message: `Your internship deployment at ${application.company.name} has been confirmed by the OJT Coordinator.`,
            eventKey: `deploy_confirmed:${deployment.id}:student`,
            link: '/student/deployment',
          },
          tx,
        );

        await this.notificationsService.notifyManyIdempotent(
          application.company.supervisors.map((sup) => ({
            userId: sup.userId,
            type: NotificationType.DEPLOYMENT_CONFIRMED,
            title: 'Intern Deployment Confirmed',
            message: `${application.student.user.firstName} ${application.student.user.lastName} is officially deployed at ${application.company.name}.`,
            eventKey: `deploy_confirmed:${deployment.id}:sup:${sup.userId}`,
            link: '/supervisor/interns',
          })),
          tx,
        );

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'DEPLOYMENT_CONFIRMED',
            entityType: 'Deployment',
            entityId: deployment.id,
            metadata: {
              applicationId: application.id,
              studentId: application.studentId,
              companyId: application.companyId,
            },
            ipAddress,
          },
        });

        return deployment;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: 'Student already has an active DEPLOYED assignment.',
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async undeployStudent(
    deploymentId: string,
    dto: UndeployStudentDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const deployment = await tx.deployment.findUnique({
        where: { id: deploymentId },
        include: {
          company: { include: { supervisors: { select: { userId: true } } } },
          student: { include: { user: { select: { id: true, firstName: true, lastName: true } } } },
        },
      });

      if (!deployment) {
        throw new NotFoundException({
          message: 'Deployment record not found.',
          code: 'NOT_FOUND',
        });
      }

      if (deployment.status !== DeploymentStatus.DEPLOYED) {
        throw new BadRequestException({
          message: `Only DEPLOYED records can be undeployed (current status: ${deployment.status}).`,
          code: 'VALIDATION_ERROR',
        });
      }

      const updatedDeployment = await tx.deployment.update({
        where: { id: deploymentId },
        data: {
          status: DeploymentStatus.UNDEPLOYED,
          undeployedById: actor.id,
          undeployedAt: new Date(),
          undeployReason: dto.undeployReason,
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
        },
      });

      await tx.application.update({
        where: { id: deployment.applicationId },
        data: {
          deploymentRequestStatus: DeploymentRequestStatus.UNDEPLOYED,
        },
      });

      if (deployment.company.occupiedSlots > 0) {
        await tx.company.update({
          where: { id: deployment.companyId },
          data: {
            occupiedSlots: { decrement: 1 },
          },
        });
      }

      await this.notificationsService.notifyIdempotent(
        {
          userId: deployment.student.user.id,
          type: NotificationType.UNDEPLOYED,
          title: 'OJT Deployment Ended',
          message: `Your deployment at ${deployment.company.name} was marked UNDEPLOYED. Reason: ${dto.undeployReason}`,
          eventKey: `undeployed:${deploymentId}:student`,
          link: '/student/deployment',
        },
        tx,
      );

      await this.notificationsService.notifyManyIdempotent(
        deployment.company.supervisors.map((sup) => ({
          userId: sup.userId,
          type: NotificationType.UNDEPLOYED,
          title: 'Intern Undeployed',
          message: `${deployment.student.user.firstName} ${deployment.student.user.lastName} has been undeployed from ${deployment.company.name}.`,
          eventKey: `undeployed:${deploymentId}:sup:${sup.userId}`,
          link: '/supervisor/interns',
        })),
        tx,
      );

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'STUDENT_UNDEPLOYED',
          entityType: 'Deployment',
          entityId: deploymentId,
          metadata: {
            studentId: deployment.studentId,
            companyId: deployment.companyId,
            undeployReason: dto.undeployReason,
          },
          ipAddress,
        },
      });

      return updatedDeployment;
    });
  }

  async completeDeployment(
    deploymentId: string,
    dto: CompleteDeploymentDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const deployment = await tx.deployment.findUnique({
        where: { id: deploymentId },
        include: { company: true },
      });

      if (!deployment) {
        throw new NotFoundException({
          message: 'Deployment record not found.',
          code: 'NOT_FOUND',
        });
      }

      if (deployment.status !== DeploymentStatus.DEPLOYED) {
        throw new BadRequestException({
          message: `Only DEPLOYED records can be marked completed (current status: ${deployment.status}).`,
          code: 'VALIDATION_ERROR',
        });
      }

      const updated = await tx.deployment.update({
        where: { id: deploymentId },
        data: {
          status: DeploymentStatus.COMPLETED,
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
        },
      });

      if (dto.creditedHours !== undefined && dto.creditedHours > 0) {
        await tx.student.update({
          where: { id: deployment.studentId },
          data: {
            accumulatedOjtHours: { increment: dto.creditedHours },
          },
        });
      }

      if (deployment.company.occupiedSlots > 0) {
        await tx.company.update({
          where: { id: deployment.companyId },
          data: {
            occupiedSlots: { decrement: 1 },
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'DEPLOYMENT_COMPLETED',
          entityType: 'Deployment',
          entityId: deploymentId,
          metadata: {
            studentId: deployment.studentId,
            companyId: deployment.companyId,
            creditedHours: dto.creditedHours ?? 0,
          },
          ipAddress,
        },
      });

      return updated;
    });
  }

  async listDeployments(query: ListDeploymentsQueryDto, actor: AuthenticatedUser) {
    const { page, limit, status, companyId } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.DeploymentWhereInput = {
      ...(status ? { status } : {}),
      ...(actor.role === UserRole.STUDENT
        ? { studentId: actor.studentId }
        : actor.role === UserRole.SUPERVISOR
          ? { companyId: actor.supervisorCompanyId }
          : companyId
            ? { companyId }
            : {}),
    };

    const [total, items] = await this.prisma.$transaction([
      this.prisma.deployment.count({ where }),
      this.prisma.deployment.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: {
            select: {
              id: true,
              studentNumber: true,
              section: true,
              accumulatedOjtHours: true,
              user: { select: { firstName: true, lastName: true, email: true } },
              program: { select: { code: true, name: true, requiredOjtHours: true } },
            },
          },
          company: {
            select: { id: true, name: true, industry: true, city: true },
          },
        },
      }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getDeploymentById(deploymentId: string, actor: AuthenticatedUser) {
    const deployment = await this.prisma.deployment.findUnique({
      where: { id: deploymentId },
      include: {
        student: {
          include: {
            user: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
                contactNumber: true,
              },
            },
            program: true,
          },
        },
        company: true,
        application: true,
        confirmedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
        undeployedBy: { select: { id: true, firstName: true, lastName: true, email: true } },
      },
    });

    if (!deployment) {
      throw new NotFoundException({
        message: 'Deployment record not found.',
        code: 'NOT_FOUND',
      });
    }

    if (actor.role === UserRole.STUDENT && deployment.studentId !== actor.studentId) {
      throw new ForbiddenException({
        message: 'You do not have access to this deployment record.',
        code: 'FORBIDDEN',
      });
    }

    if (
      actor.role === UserRole.SUPERVISOR &&
      deployment.companyId !== actor.supervisorCompanyId
    ) {
      throw new ForbiddenException({
        message: 'Supervisors can only view deployments at their assigned company.',
        code: 'FORBIDDEN',
      });
    }

    return deployment;
  }
}