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
import { createHash, randomUUID } from 'crypto';
import { PinoLogger, InjectPinoLogger } from 'nestjs-pino';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,

    @InjectPinoLogger(AuthService.name)
    private readonly logger: PinoLogger,
  ) {}

  // PASSWORD HASHING
  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, 12);
  }

  // USER REGISTRATION
  async register(registerDto: RegisterDto) {
    const startTime = Date.now();

    this.logger.debug('User registration initiated');

    try {
      const { email, password } = registerDto;

      const existingUser = await this.prisma.user.findUnique({
        where: { email },
      });

      if (existingUser) {
        this.logger.warn(
          { reason: 'EMAIL_ALREADY_REGISTERED' },
          'User registration rejected',
        );

        throw new ConflictException('Email already registered');
      }

      const hashedPassword = await this.hashPassword(password);

      const newUser = await this.prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          loginStatus: {
            create: {
              isActive: false,
            },
          },
        },
      });

      const { password: _, ...userWithoutPassword } = newUser;

      this.logger.info(
        {
          userId: newUser.id,
          action: 'USER_REGISTERED',
          durationMs: Date.now() - startTime,
        },
        'User registered successfully',
      );

      return userWithoutPassword;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        this.logger.warn(
          { reason: 'DUPLICATE_EMAIL' },
          'Duplicate registration detected',
        );

        throw new ConflictException('Email already exists');
      }

      throw error;
    }
  }

  // USER LOGIN
  async login(loginDto: LoginDto) {
    const startTime = Date.now();

    this.logger.debug('Login initiated');

    const { email, password } = loginDto;

    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!existingUser) {
      this.logger.warn({ reason: 'INVALID_CREDENTIALS' }, 'Login failed');

      throw new UnauthorizedException('Incorrect');
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      existingUser.password,
    );

    if (!isPasswordValid) {
      this.logger.warn(
        {
          userId: existingUser.id,
          reason: 'INVALID_CREDENTIALS',
        },
        'Login failed',
      );

      throw new UnauthorizedException('Incorrect');
    }

    const { password: _, ...userWithoutPassword } = existingUser;

    const result = await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      // Atomically acquire login permission
      const loginStatus = await tx.userLoginStatus.updateMany({
        where: {
          userId: existingUser.id,
          OR: [{ isActive: false }, { expiresAt: { lte: now } }],
        },
        data: {
          isActive: true,
          loginAt: now,
          expiresAt,
        },
      });

      if (loginStatus.count === 0) {
        throw new ConflictException('User is already logged in');
      }

      // Create session
      const session = await tx.session.create({
        data: {
          userId: existingUser.id,
          expiresAt,
        },
      });

      // Associate login status with session
      await tx.userLoginStatus.update({
        where: {
          userId: existingUser.id,
        },
        data: {
          loginId: session.id,
        },
      });

      // Generate tokens
      const { accessToken, refreshToken } = await this.generateTokens(
        existingUser.id,
        existingUser.email,
        existingUser.role,
        session.id,
      );

      // Store refresh token hash
      await tx.session.update({
        where: { id: session.id },
        data: {
          tokenHash: this.hashToken(refreshToken),
        },
      });

      return {
        accessToken,
        refreshToken,
      };
    });

    this.logger.info(
      {
        userId: existingUser.id,
        action: 'USER_LOGIN',
        durationMs: Date.now() - startTime,
      },
      'User logged in successfully',
    );

    return {
      user: userWithoutPassword,
      ...result,
    };
  }

  // TOKEN GENERATION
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
      userId,
      email,
      role,
      sessionId,
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(payload),

      this.jwtService.signAsync(payload, {
        secret: refreshTokenSecret,
        expiresIn: refreshTokenExpiry,
        jwtid: randomUUID(),
      }),
    ]);

    this.logger.debug({ userId }, 'Authentication tokens generated');

    return {
      accessToken,
      refreshToken,
    };
  }

  // TOKEN HASHING
  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  // CREATE SESSION
  async createSession(userId: number, refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);

    const session = await this.prisma.session.create({
      data: {
        userId,
        tokenHash,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    this.logger.info(
      {
        userId,
        action: 'SESSION_CREATED',
      },
      'User session created',
    );

    return session;
  }

  // REFRESH TOKEN ROTATION
  async refresh(refreshToken: string) {
    const startTime = Date.now();

    this.logger.debug('Token refresh initiated');

    const refreshTokenSecret =
      this.configService.get<string>('JWT_REFRESH_SECRET');

    if (!refreshTokenSecret) {
      throw new Error('JWT_REFRESH_SECRET is missing');
    }

    let payload: {
      userId: number;
      email: string;
      role: Role;
      sessionId: string;
    };

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: refreshTokenSecret,
      });
    } catch {
      this.logger.warn(
        { reason: 'TOKEN_VERIFICATION_FAILED' },
        'Token refresh rejected',
      );

      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokenHash = this.hashToken(refreshToken);

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
    });

    if (
      !session ||
      session.userId !== payload.userId ||
      session.id !== payload.sessionId ||
      session.revokedAt ||
      session.expiresAt <= new Date()
    ) {
      this.logger.warn(
        {
          userId: payload.userId,
          reason: 'INVALID_SESSION',
        },
        'Token refresh rejected',
      );

      throw new UnauthorizedException('Invalid refresh token');
    }

    const { accessToken, refreshToken: newRefreshToken } =
      await this.generateTokens(
        payload.userId,
        payload.email,
        payload.role,
        session.id,
      );

    const newTokenHash = this.hashToken(newRefreshToken);

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

      // 1. Validate and extend active login
      const loginStatus = await tx.userLoginStatus.updateMany({
        where: {
          userId: payload.userId,
          loginId: session.id,
          isActive: true,
          expiresAt: { gt: now },
        },
        data: {
          expiresAt,
        },
      });

      if (loginStatus.count === 0) {
        throw new UnauthorizedException('Login expired or no longer active');
      }

      // 2. Atomically rotate refresh token
      const updated = await tx.session.updateMany({
        where: {
          id: session.id,
          tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          tokenHash: newTokenHash,
          expiresAt,
        },
      });

      if (updated.count === 0) {
        this.logger.warn(
          {
            userId: payload.userId,
            reason: 'SESSION_ROTATION_CONFLICT',
          },
          'Refresh token rotation rejected',
        );

        throw new UnauthorizedException('Refresh token already used');
      }
    });

    this.logger.info(
      {
        userId: payload.userId,
        action: 'TOKEN_REFRESHED',
        durationMs: Date.now() - startTime,
      },
      'Refresh token rotated successfully',
    );

    return {
      accessToken,
      refreshToken: newRefreshToken,
    };
  }

  // LOGOUT FROM CURRENT DEVICE
  async logout(refreshToken: string) {
    const startTime = Date.now();

    this.logger.debug('Logout initiated');

    const tokenHash = this.hashToken(refreshToken);

    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
    });

    if (!session || session.revokedAt) {
      this.logger.warn({ reason: 'INVALID_SESSION' }, 'Logout rejected');

      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.$transaction(async (tx) => {
      // Release only the matching login
      await tx.userLoginStatus.updateMany({
        where: {
          userId: session.userId,
          loginId: session.id,
          isActive: true,
        },
        data: {
          isActive: false,
          loginId: null,
          expiresAt: null,
        },
      });

      // Revoke the session
      const result = await tx.session.updateMany({
        where: {
          id: session.id,
          tokenHash,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

      if (result.count === 0) {
        throw new UnauthorizedException('Invalid refresh token');
      }
    });

    this.logger.info(
      {
        userId: session.userId,
        action: 'USER_LOGOUT',
        durationMs: Date.now() - startTime,
      },
      'User logged out successfully',
    );

    return {
      message: 'Logged out successfully',
    };
  }

  // LOGOUT FROM ALL DEVICES
  async logoutAll(userId: number) {
    const startTime = Date.now();

    this.logger.debug({ userId }, 'Logout from all devices initiated');

    const result = await this.prisma.session.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    this.logger.info(
      {
        userId,
        action: 'USER_LOGOUT_ALL',
        revokedSessions: result.count,
        durationMs: Date.now() - startTime,
      },
      'User logged out from all devices',
    );

    return {
      message: 'Logged out from all devices successfully',
      revokedSessions: result.count,
    };
  }
}
