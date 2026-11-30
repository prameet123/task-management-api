import {
  Catch,
  ExceptionFilter,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';

import { FastifyReply, FastifyRequest } from 'fastify';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(HttpExceptionFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();

    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const message =
      exception instanceof HttpException
        ? exception.getResponse()
        : 'Internal server error';

    const logData = {
      requestId: request.id,
      method: request.method,
      path: request.routeOptions?.url ?? 'unknown',
      statusCode: status,
      errorType:
        exception instanceof Error
          ? exception.name
          : 'UnknownError',
    };

    if (status >= 500) {
      this.logger.error(
        logData,
        'Internal server error',
      );
    } else if (status === 403 || status === 429) {
      this.logger.warn(
        logData,
        'Request rejected',
      );
    } else {
      this.logger.debug(
        logData,
        'HTTP exception occurred',
      );
    }

    response.status(status).send({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      requestId: request.id,
      message,
    });
  }
}