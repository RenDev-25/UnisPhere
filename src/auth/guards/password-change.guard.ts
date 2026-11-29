import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { AuthenticatedUser } from '../interfaces/jwt-payload.interface';

const ALLOWED_PATHS_WHEN_MUST_CHANGE = [
  '/api/v1/auth/change-password',
  '/api/v1/auth/logout',
  '/api/v1/auth/me',
];

@Injectable()
export class PasswordChangeGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      user?: AuthenticatedUser;
      url?: string;
      path?: string;
    }>();

    const user = request.user;
    if (!user || !user.mustChangePassword) {
      return true;
    }

    const reqPath = (request.path || request.url || '').split('?')[0];
    if (ALLOWED_PATHS_WHEN_MUST_CHANGE.includes(reqPath)) {
      return true;
    }

    throw new ForbiddenException({
      message: 'You must change your temporary password before accessing other endpoints.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
  }
}