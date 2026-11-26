import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';

import { Observable, tap } from 'rxjs';

@Injectable()
export class LoggerInterceptor implements NestInterceptor {
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {
    const request = context.switchToHttp().getRequest();
    const method = request.method;
    const url = request.url;
    const startTime = Date.now();
    console.log(`[${method}] ${url}`);
    return next.handle().pipe(
      tap(() => {
        const responseTime = Date.now() - startTime;
        console.log(
          `[${method}] ${url} - ${responseTime}ms`,
        );
      }),
    );
  }
}