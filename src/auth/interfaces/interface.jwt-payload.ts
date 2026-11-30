import { Role } from '../../generated/prisma/enums';

export interface JwtPayload {
  userId: number;
  email: string;
  role: Role;
  sessionId: string;
}
