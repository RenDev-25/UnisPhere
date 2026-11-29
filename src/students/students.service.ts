import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { DeploymentStatus, Prisma, UserRole } from '@prisma/client';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { buildPaginationMeta } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ListStudentsQueryDto } from './dto/list-students-query.dto';
import { UpdateStudentDto } from './dto/update-student.dto';

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  async listStudents(query: ListStudentsQueryDto) {
    const { page, limit, search, programCode, eligibilityStatus } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.StudentWhereInput = {
      ...(programCode ? { program: { code: programCode } } : {}),
      ...(eligibilityStatus ? { eligibility: { status: eligibilityStatus } } : {}),
      ...(search
        ? {
            OR: [
              { studentNumber: { contains: search, mode: 'insensitive' } },
              { user: { firstName: { contains: search, mode: 'insensitive' } } },
              { user: { lastName: { contains: search, mode: 'insensitive' } } },
              { user: { email: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, students] = await this.prisma.$transaction([
      this.prisma.student.count({ where }),
      this.prisma.student.findMany({
        where,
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
            },
          },
          program: true,
          academicTerm: true,
          eligibility: true,
          deployments: {
            where: { status: DeploymentStatus.DEPLOYED },
            include: { company: { select: { id: true, name: true } } },
          },
        },
      }),
    ]);

    return {
      items: students,
      meta: buildPaginationMeta(page, limit, total),
    };
  }

  async getStudentById(studentId: string, actor: AuthenticatedUser) {
    if (actor.role === UserRole.STUDENT && actor.studentId !== studentId) {
      throw new ForbiddenException({
        message: 'Students can only view their own profile.',
        code: 'FORBIDDEN',
      });
    }

    const student = await this.prisma.student.findUnique({
      where: { id: studentId },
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
        program: true,
        academicTerm: true,
        eligibility: true,
        requirements: {
          include: { requirement: true },
          orderBy: { requirement: { sortOrder: 'asc' } },
        },
        deployments: {
          include: { company: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!student) {
      throw new NotFoundException({
        message: 'Student record not found.',
        code: 'NOT_FOUND',
      });
    }

    if (actor.role === UserRole.SUPERVISOR) {
      const hasRelation = await this.prisma.application.findFirst({
        where: {
          studentId,
          companyId: actor.supervisorCompanyId,
        },
        select: { id: true },
      });

      if (!hasRelation) {
        throw new ForbiddenException({
          message: 'You can only view students who applied to or are deployed at your company.',
          code: 'FORBIDDEN',
        });
      }
    }

    return student;
  }

  async updateStudent(studentId: string, dto: UpdateStudentDto, actor: AuthenticatedUser) {
    if (actor.role === UserRole.STUDENT && actor.studentId !== studentId) {
      throw new ForbiddenException({
        message: 'Students can only update their own record.',
        code: 'FORBIDDEN',
      });
    }

    const existing = await this.prisma.student.findUnique({ where: { id: studentId } });
    if (!existing) {
      throw new NotFoundException({
        message: 'Student record not found.',
        code: 'NOT_FOUND',
      });
    }

    const canEditHours = actor.role === UserRole.COORDINATOR;

    return this.prisma.student.update({
      where: { id: studentId },
      data: {
        ...(dto.section !== undefined ? { section: dto.section } : {}),
        ...(dto.yearLevel !== undefined ? { yearLevel: dto.yearLevel } : {}),
        ...(canEditHours && dto.accumulatedOjtHours !== undefined
          ? { accumulatedOjtHours: dto.accumulatedOjtHours }
          : {}),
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
        program: true,
        academicTerm: true,
        eligibility: true,
      },
    });
  }
}