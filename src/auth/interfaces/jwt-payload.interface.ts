import { UserRole } from '@prisma/client';

export interface JwtAccessPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
}

export interface JwtRefreshPayload {
  sub: string;
  tokenVersion: number;
  type: 'refresh';
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  mustChangePassword: boolean;
  tokenVersion: number;
  studentId?: string;
  supervisorId?: string;
  supervisorCompanyId?: string;
  coordinatorId?: string;
}