import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EligibilityStatus, Prisma, RequirementVerificationStatus, UserRole } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterStudentDto } from './dto/register-student.dto';
import { JwtAccessPayload, JwtRefreshPayload } from './interfaces/jwt-payload.interface';

export interface AuthTokenBundle {
  accessToken: string;
  refreshToken: string;
  user: Record<string, unknown>;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async registerStudent(dto: RegisterStudentDto, ipAddress?: string): Promise<AuthTokenBundle> {
    const program = await this.prisma.program.findFirst({
      where: { code: dto.programCode, isActive: true },
    });

    if (!program) {
      throw new BadRequestException({
        message: `Program code '${dto.programCode}' is invalid or inactive.`,
        code: 'VALIDATION_ERROR',
      });
    }

    const activeTerm = await this.prisma.academicTerm.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'desc' },
    });

    const requirementDefs = await this.prisma.requirementDefinition.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });

    try {
      const createdUser = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: dto.email,
            passwordHash,
            role: UserRole.STUDENT,
            firstName: dto.firstName,
            lastName: dto.lastName,
            middleName: dto.middleName,
            contactNumber: dto.contactNumber,
            isActive: true,
            mustChangePassword: false,
            lastLoginAt: new Date(),
          },
        });

        const student = await tx.student.create({
          data: {
            userId: user.id,
            studentNumber: dto.studentNumber,
            programId: program.id,
            academicTermId: activeTerm?.id,
            section: dto.section,
            yearLevel: dto.yearLevel ?? 4,
          },
        });

        if (requirementDefs.length > 0) {
          await tx.studentRequirement.createMany({
            data: requirementDefs.map((def) => ({
              studentId: student.id,
              requirementId: def.id,
              status: RequirementVerificationStatus.PENDING,
            })),
          });
        }

        await tx.eligibility.create({
          data: {
            studentId: student.id,
            status: EligibilityStatus.PENDING,
            completionPercentage: 0,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            action: 'STUDENT_REGISTERED',
            entityType: 'User',
            entityId: user.id,
            metadata: { studentId: student.id, studentNumber: dto.studentNumber, programCode: program.code },
            ipAddress,
          },
        });

        return tx.user.findUniqueOrThrow({
          where: { id: user.id },
          include: {
            studentProfile: {
              include: { program: true, academicTerm: true, eligibility: true },
            },
          },
        });
      });

      const tokens = await this.issueTokens({
        sub: createdUser.id,
        email: createdUser.email,
        role: createdUser.role,
        tokenVersion: createdUser.tokenVersion,
      });

      return {
        ...tokens,
        user: this.sanitizeUser(createdUser),
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          message: 'An account with this email or student number already exists.',
          code: 'CONFLICT',
        });
      }
      throw error;
    }
  }

  async login(dto: LoginDto, ipAddress?: string): Promise<AuthTokenBundle> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        message: 'Invalid email or password.',
        code: 'UNAUTHORIZED',
      });
    }

    const validPassword = await argon2.verify(user.passwordHash, dto.password);
    if (!validPassword) {
      throw new UnauthorizedException({
        message: 'Invalid email or password.',
        code: 'UNAUTHORIZED',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'USER_LOGGED_IN',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
      },
    });

    const tokens = await this.issueTokens({
      sub: user.id,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(user),
    };
  }

  async refresh(refreshToken: string): Promise<AuthTokenBundle> {
    if (!refreshToken) {
      throw new UnauthorizedException({
        message: 'Refresh token cookie is missing.',
        code: 'UNAUTHORIZED',
      });
    }

    let decoded: JwtRefreshPayload;
    try {
      decoded = await this.jwtService.verifyAsync<JwtRefreshPayload>(refreshToken, {
        secret: this.configService.getOrThrow<string>('jwt.secret'),
      });
    } catch {
      throw new UnauthorizedException({
        message: 'Refresh token is invalid or expired.',
        code: 'UNAUTHORIZED',
      });
    }

    if (decoded.type !== 'refresh') {
      throw new UnauthorizedException({
        message: 'Invalid token type.',
        code: 'UNAUTHORIZED',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: decoded.sub },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
      throw new UnauthorizedException({
        message: 'Refresh token has been revoked.',
        code: 'UNAUTHORIZED',
      });
    }

    const rotatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: { tokenVersion: { increment: 1 } },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    const tokens = await this.issueTokens({
      sub: rotatedUser.id,
      email: rotatedUser.email,
      role: rotatedUser.role,
      tokenVersion: rotatedUser.tokenVersion,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(rotatedUser),
    };
  }

  async logout(userId: string, ipAddress?: string): Promise<{ loggedOut: true }> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { tokenVersion: { increment: 1 } },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'USER_LOGGED_OUT',
        entityType: 'User',
        entityId: userId,
        ipAddress,
      },
    });

    return { loggedOut: true };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    ipAddress?: string,
  ): Promise<AuthTokenBundle> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        message: 'User account not found or inactive.',
        code: 'UNAUTHORIZED',
      });
    }

    const isCurrentValid = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!isCurrentValid) {
      throw new BadRequestException({
        message: 'Current password is incorrect.',
        code: 'VALIDATION_ERROR',
      });
    }

    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException({
        message: 'New password must be different from your current password.',
        code: 'VALIDATION_ERROR',
      });
    }

    const newPasswordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });

    const updatedUser = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newPasswordHash,
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'PASSWORD_CHANGED',
        entityType: 'User',
        entityId: user.id,
        ipAddress,
      },
    });

    const tokens = await this.issueTokens({
      sub: updatedUser.id,
      email: updatedUser.email,
      role: updatedUser.role,
      tokenVersion: updatedUser.tokenVersion,
    });

    return {
      ...tokens,
      user: this.sanitizeUser(updatedUser),
    };
  }

  async getMe(userId: string): Promise<Record<string, unknown>> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException({
        message: 'User account not found or inactive.',
        code: 'UNAUTHORIZED',
      });
    }

    return this.sanitizeUser(user);
  }

  private async issueTokens(payload: JwtAccessPayload): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const accessExpiresIn = this.configService.get<string>('jwt.accessExpiresIn', '15m');
    const refreshExpiresIn = this.configService.get<string>('jwt.refreshExpiresIn', '7d');

    const refreshPayload: JwtRefreshPayload = {
      sub: payload.sub,
      tokenVersion: payload.tokenVersion,
      type: 'refresh',
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload, { expiresIn: accessExpiresIn as never }),
      this.jwtService.signAsync(refreshPayload, { expiresIn: refreshExpiresIn as never }),
    ]);

    return { accessToken, refreshToken };
  }

  private sanitizeUser<T extends { passwordHash?: string }>(user: T): Omit<T, 'passwordHash'> {
    const { passwordHash: _ignored, ...safeUser } = user;
    return safeUser;
  }
}