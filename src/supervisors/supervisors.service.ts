import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { buildPaginationMeta, PaginationQueryDto } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateSupervisorDto } from './dto/create-supervisor.dto';
import { UpdateSupervisorDto } from './dto/update-supervisor.dto';

@Injectable()
export class SupervisorsService {
  constructor(private readonly prisma: PrismaService) {}

  async createSupervisor(dto: CreateSupervisorDto, actor: AuthenticatedUser, ipAddress?: string) {
    const company = await this.prisma.company.findFirst({
      where: { id: dto.companyId, deletedAt: null },
    });

    if (!company) {
      throw new BadRequestException({
        message: 'Target host company does not exist or has been archived.',
        code: 'VALIDATION_ERROR',
      });
    }

    const temporaryPassword = this.generateTemporaryPassword();
    const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            role: UserRole.SUPERVISOR,
            firstName: dto.firstName,
            lastName: dto.lastName,
            middleName: dto.middleName,
            contactNumber: dto.contactNumber,
            isActive: true,
            mustChangePassword: true,
          },
        });

        const supervisor = await tx.supervisor.create({
          data: {
            userId: user.id,
            companyId: company.id,
            position: dto.position,
            department: dto.department,
          },
          include: {
            user: {
              select: {
                id: true,
                email: true,
                role: true,
                firstName: true,
                lastName: true,
                middleName: true,
                contactNumber: true,
                isActive: true,
                mustChangePassword: true,
              },
            },
            company: { select: { id: true, name: true } },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'SUPERVISOR_PROVISIONED',
            entityType: 'Supervisor',
            entityId: supervisor.id,
            metadata: { userId: user.id, companyId: company.id, email: user.email },
            ipAddress,
          },
        });

        return supervisor;
      });

      return {
        supervisor: created,
        temporaryPassword,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: 'A user account with this email already exists.',
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async listSupervisors(query: PaginationQueryDto) {
    const { page, limit } = query;
    const skip = (page - 1) * limit;

    const [total, items] = await this.prisma.$transaction([
      this.prisma.supervisor.count(),
      this.prisma.supervisor.findMany({
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              middleName: true,
              contactNumber: true,
              isActive: true,
              mustChangePassword: true,
            },
          },
          company: { select: { id: true, name: true } },
        },
      }),
    ]);

    return {
      items,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async updateSupervisor(
    supervisorId: string,
    dto: UpdateSupervisorDto,
    actor: AuthenticatedUser,
  ) {
    if (actor.role === UserRole.SUPERVISOR && actor.supervisorId !== supervisorId) {
      throw new ForbiddenException({
        message: 'Supervisors can only update their own profile.',
        code: 'FORBIDDEN',
      });
    }

    const existing = await this.prisma.supervisor.findUnique({ where: { id: supervisorId } });
    if (!existing) {
      throw new NotFoundException({
        message: 'Supervisor profile not found.',
        code: 'NOT_FOUND',
      });
    }

    return this.prisma.supervisor.update({
      where: { id: supervisorId },
      data: {
        ...(dto.position !== undefined ? { position: dto.position } : {}),
        ...(dto.department !== undefined ? { department: dto.department } : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            middleName: true,
            contactNumber: true,
            isActive: true,
          },
        },
        company: { select: { id: true, name: true } },
      },
    });
  }

  private generateTemporaryPassword(): string {
    const randomPart = randomBytes(6).toString('base64url');
    return `Ojt#${randomPart}9A`;
  }
}