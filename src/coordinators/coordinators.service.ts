import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateCoordinatorDto } from './dto/update-coordinator.dto';

@Injectable()
export class CoordinatorsService {
  constructor(private readonly prisma: PrismaService) {}

  async listCoordinators() {
    return this.prisma.coordinator.findMany({
      orderBy: { createdAt: 'asc' },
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
      },
    });
  }

  async updateCoordinator(
    coordinatorId: string,
    dto: UpdateCoordinatorDto,
    actor: AuthenticatedUser,
  ) {
    if (actor.coordinatorId !== coordinatorId) {
      throw new ForbiddenException({
        message: 'Coordinators can only update their own coordinator profile.',
        code: 'FORBIDDEN',
      });
    }

    const existing = await this.prisma.coordinator.findUnique({ where: { id: coordinatorId } });
    if (!existing) {
      throw new NotFoundException({
        message: 'Coordinator profile not found.',
        code: 'NOT_FOUND',
      });
    }

    return this.prisma.coordinator.update({
      where: { id: coordinatorId },
      data: {
        ...(dto.collegeScope !== undefined ? { collegeScope: dto.collegeScope } : {}),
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
      },
    });
  }
}