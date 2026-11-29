import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DeploymentStatus, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { buildPaginationMeta } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCompanyDto } from './dto/create-company.dto';
import { ListCompaniesQueryDto } from './dto/list-companies-query.dto';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  async listPrograms() {
    return this.prisma.program.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
  }

  async listCompanies(query: ListCompaniesQueryDto, actor: AuthenticatedUser) {
    const { page, limit, search, industry, city, programCode, hasAvailableSlots, isPublished } =
      query;
    const skip = (page - 1) * limit;

    const isCoordinator = actor.role === UserRole.COORDINATOR;

    const where: Prisma.CompanyWhereInput = {
      deletedAt: null,
      ...(isCoordinator
        ? isPublished !== undefined
          ? { isPublished }
          : {}
        : actor.role === UserRole.SUPERVISOR && actor.supervisorCompanyId
          ? {
              OR: [
                { isPublished: true, isActive: true },
                { id: actor.supervisorCompanyId },
              ],
            }
          : { isPublished: true, isActive: true }),
      ...(industry ? { industry: { contains: industry, mode: 'insensitive' } } : {}),
      ...(city ? { city: { contains: city, mode: 'insensitive' } } : {}),
      ...(programCode
        ? {
            programs: {
              some: {
                program: { code: programCode },
              },
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { industry: { contains: search, mode: 'insensitive' } },
              { address: { contains: search, mode: 'insensitive' } },
              { city: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rawCompanies] = await this.prisma.$transaction([
      this.prisma.company.count({ where }),
      this.prisma.company.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ isPublished: 'desc' }, { name: 'asc' }],
        include: {
          programs: {
            include: { program: true },
          },
          _count: {
            select: {
              supervisors: true,
              applications: true,
              deployments: { where: { status: DeploymentStatus.DEPLOYED } },
            },
          },
        },
      }),
    ]);

    const mapped = rawCompanies
      .map((company) => this.formatCompany(company))
      .filter((company) => (hasAvailableSlots ? company.availableSlots > 0 : true));

    return {
      items: mapped,
      meta: buildPaginationMeta(page, limit, hasAvailableSlots ? mapped.length : total),
    };
  }

  async getCompanyById(companyId: string, actor: AuthenticatedUser) {
    const company = await this.prisma.company.findFirst({
      where: {
        id: companyId,
        deletedAt: null,
        ...(actor.role === UserRole.COORDINATOR
          ? {}
          : actor.role === UserRole.SUPERVISOR && actor.supervisorCompanyId === companyId
            ? {}
            : { isPublished: true, isActive: true }),
      },
      include: {
        programs: {
          include: { program: true },
        },
        supervisors: {
          include: {
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
                contactNumber: true,
                isActive: true,
              },
            },
          },
        },
        _count: {
          select: {
            supervisors: true,
            applications: true,
            deployments: { where: { status: DeploymentStatus.DEPLOYED } },
          },
        },
      },
    });

    if (!company) {
      throw new NotFoundException({
        message: 'Host company not found.',
        code: 'NOT_FOUND',
      });
    }

    return this.formatCompany(company);
  }

  async createCompany(dto: CreateCompanyDto, actor: AuthenticatedUser, ipAddress?: string) {
    const programIds = await this.resolveProgramIds(dto.programCodes);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const company = await tx.company.create({
          data: {
            name: dto.name,
            industry: dto.industry,
            address: dto.address,
            city: dto.city,
            contactPerson: dto.contactPerson,
            contactEmail: dto.contactEmail,
            contactPhone: dto.contactPhone,
            description: dto.description,
            websiteUrl: dto.websiteUrl,
            totalSlots: dto.totalSlots,
            occupiedSlots: 0,
            isPublished: dto.isPublished ?? false,
            isActive: true,
            ...(programIds.length > 0
              ? {
                  programs: {
                    create: programIds.map((programId) => ({ programId })),
                  },
                }
              : {}),
          },
          include: {
            programs: { include: { program: true } },
            _count: {
              select: {
                supervisors: true,
                applications: true,
                deployments: { where: { status: DeploymentStatus.DEPLOYED } },
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'COMPANY_CREATED',
            entityType: 'Company',
            entityId: company.id,
            metadata: { name: company.name, totalSlots: company.totalSlots },
            ipAddress,
          },
        });

        return company;
      });

      return this.formatCompany(created);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: `A host company named '${dto.name}' already exists.`,
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async updateCompany(
    companyId: string,
    dto: UpdateCompanyDto,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ) {
    const existing = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        message: 'Host company not found.',
        code: 'NOT_FOUND',
      });
    }

    if (dto.totalSlots !== undefined && dto.totalSlots < existing.occupiedSlots) {
      throw new BadRequestException({
        message: `totalSlots (${dto.totalSlots}) cannot be less than currently occupiedSlots (${existing.occupiedSlots}).`,
        code: 'VALIDATION_ERROR',
      });
    }

    const programIds =
      dto.programCodes !== undefined ? await this.resolveProgramIds(dto.programCodes) : undefined;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        if (programIds !== undefined) {
          await tx.companyProgram.deleteMany({ where: { companyId } });
          if (programIds.length > 0) {
            await tx.companyProgram.createMany({
              data: programIds.map((programId) => ({ companyId, programId })),
            });
          }
        }

        const company = await tx.company.update({
          where: { id: companyId },
          data: {
            ...(dto.name !== undefined ? { name: dto.name } : {}),
            ...(dto.industry !== undefined ? { industry: dto.industry } : {}),
            ...(dto.address !== undefined ? { address: dto.address } : {}),
            ...(dto.city !== undefined ? { city: dto.city } : {}),
            ...(dto.contactPerson !== undefined ? { contactPerson: dto.contactPerson } : {}),
            ...(dto.contactEmail !== undefined ? { contactEmail: dto.contactEmail } : {}),
            ...(dto.contactPhone !== undefined ? { contactPhone: dto.contactPhone } : {}),
            ...(dto.description !== undefined ? { description: dto.description } : {}),
            ...(dto.websiteUrl !== undefined ? { websiteUrl: dto.websiteUrl } : {}),
            ...(dto.totalSlots !== undefined ? { totalSlots: dto.totalSlots } : {}),
            ...(dto.isPublished !== undefined ? { isPublished: dto.isPublished } : {}),
            ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          },
          include: {
            programs: { include: { program: true } },
            _count: {
              select: {
                supervisors: true,
                applications: true,
                deployments: { where: { status: DeploymentStatus.DEPLOYED } },
              },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: actor.id,
            action: 'COMPANY_UPDATED',
            entityType: 'Company',
            entityId: company.id,
            ipAddress,
          },
        });

        return company;
      });

      return this.formatCompany(updated);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: `A host company named '${dto.name}' already exists.`,
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async archiveCompany(companyId: string, actor: AuthenticatedUser, ipAddress?: string) {
    const existing = await this.prisma.company.findFirst({
      where: { id: companyId, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        message: 'Host company not found.',
        code: 'NOT_FOUND',
      });
    }

    const activeDeployments = await this.prisma.deployment.count({
      where: { companyId, status: DeploymentStatus.DEPLOYED },
    });

    if (activeDeployments > 0) {
      throw new BadRequestException({
        message: `Cannot archive company while ${activeDeployments} student(s) are actively deployed there.`,
        code: 'VALIDATION_ERROR',
      });
    }

    await this.prisma.$transaction([
      this.prisma.company.update({
        where: { id: companyId },
        data: {
          deletedAt: new Date(),
          isPublished: false,
          isActive: false,
        },
      }),
      this.prisma.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'COMPANY_ARCHIVED',
          entityType: 'Company',
          entityId: companyId,
          ipAddress,
        },
      }),
    ]);

    return { archived: true, id: companyId };
  }

  private async resolveProgramIds(programCodes?: string[]): Promise<string[]> {
    if (!programCodes || programCodes.length === 0) {
      return [];
    }

    const programs = await this.prisma.program.findMany({
      where: { code: { in: programCodes }, isActive: true },
      select: { id: true, code: true },
    });

    if (programs.length !== programCodes.length) {
      const found = new Set(programs.map((p) => p.code));
      const missing = programCodes.filter((c) => !found.has(c));
      throw new BadRequestException({
        message: `Invalid or inactive program code(s): ${missing.join(', ')}`,
        code: 'VALIDATION_ERROR',
      });
    }

    return programs.map((p) => p.id);
  }

  private formatCompany<
    T extends {
      totalSlots: number;
      occupiedSlots: number;
      programs: Array<{ program: unknown }>;
    },
  >(company: T) {
    return {
      ...company,
      availableSlots: Math.max(0, company.totalSlots - company.occupiedSlots),
      programs: company.programs.map((cp) => cp.program),
    };
  }
}