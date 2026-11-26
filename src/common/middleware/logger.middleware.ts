import { Injectable } from '@nestjs/common';
import { FastifyReply } from 'fastify/types/reply';
import { FastifyRequest } from 'fastify/types/request';

@Injectable()
export class LoggerMiddleware {
  use(req: FastifyRequest, res: FastifyReply, next: () => void) {
    console.log(`[${req.method}] ${req.originalUrl}`);
    next();
  }
}
