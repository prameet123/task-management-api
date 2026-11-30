import {
  Injectable,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';

import * as bcrypt from 'bcrypt';
import { RegisterDto } from './dto/register.dto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto } from './dto/login.dto';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '../generated/prisma/client';
import { ConfigService } from '@nestjs/config';
import { Role } from '../generated/prisma/enums';
import type { SignOptions } from 'jsonwebtoken';
import { createHash, randomBytes } from 'crypto';
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  async register(registerDto: RegisterDto) {
    try {
      const { email, password } = registerDto;

      const existingUser = await this.prisma.user.findUnique({
        where: { email },
      });

      if (existingUser) {
        throw new ConflictException('Email already registered');
      }

      const hashedPassword = await this.hashPassword(password);

      const newUser = await this.prisma.user.create({
        data: {
          email,
          password: hashedPassword,
        },
      });

      const { password: _, ...userWithoutPassword } = newUser;
      return userWithoutPassword;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Email already exists');
      }

      throw error;
    }
  }
  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });
    if (!existingUser) {
      throw new UnauthorizedException('Incorrect');
    }
    const isPasswordValid = await bcrypt.compare(
      password,
      existingUser.password,
    );
    if (!isPasswordValid) {
      throw new UnauthorizedException('Incorrect');
    }
    const { password: _, ...userWithoutPassword } = existingUser;
    const tokens = await this.prisma.$transaction(async (tx) => {
      // 1. Create session first
      const session = await tx.session.create({
        data: {
          userId: existingUser.id,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      });

      // 2. Generate tokens with session ID
      const { accessToken, refreshToken } = await this.generateTokens(
        existingUser.id,
        existingUser.email,
        existingUser.role,
        session.id,
      );

      // 3. Hash and save refresh token
      await tx.session.update({
        where: { id: session.id },
        data: {
          tokenHash: this.hashToken(refreshToken),
        },
      });

      return { accessToken, refreshToken };
    });

    return {
      user: userWithoutPassword,
      ...tokens,
    };
  }
  async generateTokens(
    userId: number,
    email: string,
    role: Role,
    sessionId: string,
  ) {
    const refreshTokenSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET');
    if (!refreshTokenSecret) {
      throw new Error('JWT_REFRESH_SECRET is missing');
    }
    const refreshTokenExpiry = (this.configService.get<string>(
      'JWT_REFRESH_EXPIRED',
    ) ?? '7d') as SignOptions['expiresIn'];
    const payload = {
      userId: userId,
      email: email,
      role: role,
      sessionId
    };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),
      this.jwtService.signAsync(payload, {
        secret: refreshTokenSecret,
        expiresIn: refreshTokenExpiry,
      }),
    ]);
    return { accessToken, refreshToken };
  }
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
  async createSession(userId: number, refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    return this.prisma.session.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
  }
  async refresh(refreshToken: string) {
    const refreshTokenSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET');

    if (!refreshTokenSecret) {
      throw new Error('JWT_REFRESH_SECRET is missing');
    }

    // 1. Verify refresh token
    let payload: {
      userId: number;
      email: string;
      role: Role;
    };

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshTokenSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // 2. Hash the received token
    const tokenHash = this.hashToken(refreshToken);

    // 3. Find the session
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
    });

    if (
      !session ||
      session.userId !== payload.userId ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // 4. Generate new tokens
    const { accessToken, refreshToken: newRefreshToken } =
      await this.generateTokens(payload.userId, payload.email, payload.role, session.id);

    // 5. Replace old hash with new hash
    const newTokenHash = this.hashToken(newRefreshToken);

    const updated = await this.prisma.session.updateMany({
      where: {
        id: session.id,
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: {
        tokenHash: newTokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    if (updated.count === 0) {
      throw new UnauthorizedException('Refresh token already used');
    }

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }
  async logout(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
    });

    if (!session || session.revokedAt) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.session.update({
      where: { id: session.id },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      message: 'Logged out successfully',
    };
  }
  async logoutAll(userId: number) {
    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return {
      message: 'Logged out from all devices successfully',
      revokedSessions: result.count,
    };
  }
}
