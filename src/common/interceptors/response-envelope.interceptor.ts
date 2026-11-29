import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, map } from 'rxjs';
import { SKIP_ENVELOPE_KEY } from '../decorators/skip-envelope.decorator';
import { ApiSuccessResponse } from '../interfaces/api-response.interface';

@Injectable()
export class ResponseEnvelopeInterceptor<T>
  implements NestInterceptor<T, ApiSuccessResponse<T> | T>
{
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiSuccessResponse<T> | T> {
    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (skip) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload: unknown) => {
        if (
          payload !== null &&
          typeof payload === 'object' &&
          'success' in payload &&
          typeof (payload as { success: unknown }).success === 'boolean'
        ) {
          return payload as ApiSuccessResponse<T>;
        }

        if (
          payload !== null &&
          typeof payload === 'object' &&
          'items' in payload &&
          'meta' in payload
        ) {
          const paginated = payload as { items: T; meta: Record<string, unknown> };
          return {
            success: true,
            data: paginated.items,
            meta: paginated.meta,
          };
        }

        return {
          success: true,
          data: payload as T,
        };
      }),
    );
  }
}
