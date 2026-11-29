import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateUserProfileDto } from './dto/update-user-profile.dto';
import { UpdateUserStatusDto } from './dto/update-user-status.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async updateMyProfile(userId: string, dto: UpdateUserProfileDto, ipAddress?: string) {
    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
        ...(dto.middleName !== undefined ? { middleName: dto.middleName } : {}),
        ...(dto.contactNumber !== undefined ? { contactNumber: dto.contactNumber } : {}),
      },
      include: {
        studentProfile: { include: { program: true, academicTerm: true, eligibility: true } },
        supervisorProfile: { include: { company: { select: { id: true, name: true } } } },
        coordinatorProfile: true,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: userId,
        action: 'USER_PROFILE_UPDATED',
        entityType: 'User',
        entityId: userId,
        ipAddress,
      },
    });

    const { passwordHash: _ignored, ...safeUser } = updated;
    return safeUser;
  }

  async updateUserStatus(
    actorUserId: string,
    targetUserId: string,
    dto: UpdateUserStatusDto,
    ipAddress?: string,
  ) {
    if (actorUserId === targetUserId && !dto.isActive) {
      throw new BadRequestException({
        message: 'You cannot deactivate your own account.',
        code: 'VALIDATION_ERROR',
      });
    }

    const existing = await this.prisma.user.findUnique({ where: { id: targetUserId } });
    if (!existing) {
      throw new NotFoundException({
        message: 'User not found.',
        code: 'NOT_FOUND',
      });
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data: {
        isActive: dto.isActive,
        ...(dto.isActive ? {} : { tokenVersion: { increment: 1 } }),
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actorUserId,
        action: dto.isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
        entityType: 'User',
        entityId: targetUserId,
        metadata: { isActive: dto.isActive },
        ipAddress,
      },
    });

    const { passwordHash: _ignored, ...safeUser } = updated;
    return safeUser;
  }
}