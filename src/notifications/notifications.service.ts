import { Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma } from '@prisma/client';
import { buildPaginationMeta } from '../common/dto/pagination-query.dto';
import { PrismaService } from '../prisma/prisma.service';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  eventKey: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async notifyIdempotent(input: CreateNotificationInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    return db.notification.upsert({
      where: { eventKey: input.eventKey },
      update: {},
      create: {
        userId: input.userId,
        type: input.type,
        title: input.title,
        message: input.message,
        eventKey: input.eventKey,
        link: input.link,
      },
    });
  }

  async notifyManyIdempotent(inputs: CreateNotificationInput[], tx?: Prisma.TransactionClient) {
    if (inputs.length === 0) return;
    for (const item of inputs) {
      await this.notifyIdempotent(item, tx);
    }
  }

  async listUserNotifications(userId: string, query: ListNotificationsQueryDto) {
    const { page, limit, unreadOnly } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [total, unreadCount, items] = await this.prisma.$transaction([
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId, isRead: false } }),
      this.prisma.notification.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    return {
      items,
      meta: {
        ...buildPaginationMeta(page, limit, total),
        unreadCount,
      },
    };
  }

  async markAsRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });

    if (!existing) {
      throw new NotFoundException({
        message: 'Notification not found.',
        code: 'NOT_FOUND',
      });
    }

    if (existing.isRead) {
      return existing;
    }

    return this.prisma.notification.update({
      where: { id: notificationId },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });
  }

  async markAllAsRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, isRead: false },
      data: {
        isRead: true,
        readAt: new Date(),
      },
    });

    return { updatedCount: result.count };
  }
}