import { FastifyRequest } from 'fastify';
import { Role } from '../../generated/prisma/enums';

export interface AuthenticatedRequest extends FastifyRequest {
  user: {
    userId: number;
    email: string;
    role: Role
  };
}