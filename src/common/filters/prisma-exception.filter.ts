import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';

import { FastifyReply, FastifyRequest } from 'fastify';
import { Prisma } from '../../generated/prisma/client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';

@Catch(
  Prisma.PrismaClientKnownRequestError,
  Prisma.PrismaClientInitializationError,
)
export class PrismaExceptionFilter implements ExceptionFilter {
  constructor(
    @InjectPinoLogger(PrismaExceptionFilter.name)
    private readonly logger: PinoLogger,
  ) {}

  catch(
    exception:
      | Prisma.PrismaClientKnownRequestError
      | Prisma.PrismaClientInitializationError,
    host: ArgumentsHost,
  ) {
    const ctx = host.switchToHttp();

    const response = ctx.getResponse<FastifyReply>();
    const request = ctx.getRequest<FastifyRequest>();

    let status: number;
    let message: string;
    let errorCode: string;

    if (
      exception instanceof Prisma.PrismaClientInitializationError
    ) {
      status = HttpStatus.SERVICE_UNAVAILABLE;
      message = 'Database service is unavailable';
      errorCode = exception.errorCode ?? 'DB_INIT_ERROR';
    } else {
      errorCode = exception.code;

      switch (exception.code) {
        case 'P2002':
          status = HttpStatus.CONFLICT;
          message = 'Duplicate record';
          break;

        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          message = 'Record not found';
          break;

        case 'P2003':
          status = HttpStatus.CONFLICT;
          message = 'Foreign key constraint failed';
          break;

        default:
          status = HttpStatus.INTERNAL_SERVER_ERROR;
          message = 'Database operation failed';
      }
    }

    const logData = {
      requestId: request.id,
      method: request.method,
      path: request.routeOptions?.url ?? 'unknown',
      statusCode: status,
      errorCode,
      errorType: exception.name,
    };

    if (status >= 500) {
      this.logger.error(
        logData,
        'Database operation failed',
      );
    } else {
      this.logger.warn(
        logData,
        'Database operation rejected',
      );
    }

    response.status(status).send({
      success: false,
      statusCode: status,
      requestId: request.id,
      message,
    });
  }
}