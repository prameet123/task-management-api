import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../generated/prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { getLoggerToken } from 'nestjs-pino';

const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('AuthService', () => {
  let service: AuthService;

  const mockPrismaService = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    session: {
      create: jest.fn(),
      update: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockLoginStatus = {
    updateMany: jest.fn(),
    update: jest.fn(),
  };

  const mockJwtService = {
    signAsync: jest.fn(),
    verifyAsync: jest.fn(),
  };

  const configValues: Record<string, string> = {
    JWT_SECRET: 'test-access-secret-123456789012345',
    JWT_REFRESH_SECRET: 'test-refresh-secret-123456789',
    JWT_EXPIRED: '15m',
    JWT_REFRESH_EXPIRED: '7d',
  };

  const mockConfigService = {
    get: jest.fn((key: string): string | undefined => configValues[key]),
  };
  const mockLogger = {
    trace: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    fatal: jest.fn(),
    setContext: jest.fn(),
  };
  const userRecord = {
    id: 1,
    email: 'test@example.com',
    password: 'hashed',
    role: 'USER' as const,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    mockLoginStatus.updateMany.mockResolvedValue({ count: 1 });
    mockLoginStatus.update.mockResolvedValue({});
    mockPrismaService.$transaction.mockImplementation(async (callback) =>
      callback({ session: mockPrismaService.session, userLoginStatus: mockLoginStatus }),
    );

    mockConfigService.get.mockImplementation(
      (key: string) => configValues[key],
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrismaService },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },

        // Newly added provider
        {
          provide: getLoggerToken(AuthService.name),
          useValue: mockLogger,
        },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    const registerDto = {
      email: 'test@example.com',
      password: 'Password@123',
    };

    it('should register a user successfully and omit the password', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      mockPrismaService.user.create.mockResolvedValue({
        ...userRecord,
        password: 'temporary-hash',
      });

      const result = await service.register(registerDto);

      expect(mockPrismaService.user.findUnique).toHaveBeenCalledWith({
        where: { email: registerDto.email },
      });

      const createCall = mockPrismaService.user.create.mock.calls[0][0];
      const hashedPassword = createCall.data.password;
      expect(hashedPassword).not.toBe(registerDto.password);
      expect(await bcrypt.compare(registerDto.password, hashedPassword)).toBe(
        true,
      );

      expect(result).not.toHaveProperty('password');
      expect(result.email).toBe(registerDto.email);
      expect(result.id).toBe(1);
    });

    it('should throw ConflictException when email already exists', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(userRecord);

      await expect(service.register(registerDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.register(registerDto)).rejects.toThrow(
        'Email already registered',
      );
      expect(mockPrismaService.user.create).not.toHaveBeenCalled();
    });

    it('should throw ConflictException on Prisma unique constraint (P2002)', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);
      const prismaError = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed',
        { code: 'P2002', clientVersion: '7.10.1' },
      );
      mockPrismaService.user.create.mockRejectedValue(prismaError);

      await expect(service.register(registerDto)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.register(registerDto)).rejects.toThrow(
        'Email already exists',
      );
    });

    it('should rethrow unexpected database errors', async () => {
      mockPrismaService.user.findUnique.mockRejectedValue(
        new Error('connection refused'),
      );

      await expect(service.register(registerDto)).rejects.toThrow(
        'connection refused',
      );
    });
  });

  describe('hashPassword', () => {
    it('should hash password correctly', async () => {
      const password = 'Password@123';
      const hashedPassword = await service.hashPassword(password);

      expect(hashedPassword).not.toBe(password);
      expect(await bcrypt.compare(password, hashedPassword)).toBe(true);
    });
  });

  describe('login', () => {
    const loginDto = {
      email: 'test@example.com',
      password: 'Password@123',
    };

    const mockLoginTransaction = (sessionUpdate?: jest.Mock) => {
      mockPrismaService.$transaction.mockImplementation(async (callback) => {
        const tx = {
          userLoginStatus: mockLoginStatus,
          session: {
            create: jest.fn().mockResolvedValue({ id: 'session-123' }),
            update:
              sessionUpdate ??
              jest.fn().mockResolvedValue({ id: 'session-123' }),
          },
        };
        return callback(tx);
      });
    };

    it('should login successfully, issue tokens, and omit the password', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });
      mockLoginTransaction();
      mockJwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      const result = await service.login(loginDto);

      expect(result.accessToken).toBe('access-token');
      expect(result.refreshToken).toBe('refresh-token');
      expect(result.user).not.toHaveProperty('password');
      expect(result.user.email).toBe(loginDto.email);
      expect(mockPrismaService.$transaction).toHaveBeenCalled();
      expect(mockLoginStatus.updateMany).toHaveBeenCalledWith({
        where: { userId: 1, OR: [{ isActive: false }, { expiresAt: { lte: expect.any(Date) } }] },
        data: { isActive: true, loginAt: expect.any(Date), expiresAt: expect.any(Date) },
      });
      expect(mockLoginStatus.update).toHaveBeenCalledWith({ where: { userId: 1 }, data: { loginId: 'session-123' } });
      expect(mockJwtService.signAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 1,
          email: loginDto.email,
          role: 'USER',
          sessionId: 'session-123',
        }),
      );
    });

    it('should throw UnauthorizedException when user does not exist', async () => {
      mockPrismaService.user.findUnique.mockResolvedValue(null);

      await expect(service.login(loginDto)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(service.login(loginDto)).rejects.toThrow('Incorrect');
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });

    it('should throw UnauthorizedException when password is incorrect', async () => {
      const hashedPassword = await bcrypt.hash('CorrectPassword@123', 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });

      await expect(
        service.login({ ...loginDto, password: 'WrongPassword@123' }),
      ).rejects.toThrow('Incorrect');
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });

    it('should store hashed refresh token in session', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });
      const mockSessionUpdate = jest.fn().mockResolvedValue({});
      mockLoginTransaction(mockSessionUpdate);
      mockJwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      await service.login(loginDto);

      const updateCall = mockSessionUpdate.mock.calls[0][0];
      expect(updateCall.where).toEqual({ id: 'session-123' });
      expect(updateCall.data.tokenHash).toBe(hashToken('refresh-token'));
    });

    it('should reject login when JWT generation fails', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });
      mockLoginTransaction();
      mockJwtService.signAsync.mockRejectedValue(
        new Error('JWT generation failed'),
      );

      await expect(service.login(loginDto)).rejects.toThrow(
        'JWT generation failed',
      );
    });

    it('should reject login when saving refresh token hash fails', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });
      mockLoginTransaction(
        jest.fn().mockRejectedValue(new Error('Database update failed')),
      );
      mockJwtService.signAsync
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token');

      await expect(service.login(loginDto)).rejects.toThrow(
        'Database update failed',
      );
    });

    it('should reject login when refresh token secret is missing', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({
        ...userRecord,
        password: hashedPassword,
      });
      mockLoginTransaction();
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'JWT_REFRESH_SECRET') return undefined as unknown as string;
        return configValues[key];
      });

      await expect(service.login(loginDto)).rejects.toThrow(
        'JWT_REFRESH_SECRET is missing',
      );
    });
    it('should reject login when another active login exists', async () => {
      const hashedPassword = await bcrypt.hash(loginDto.password, 12);
      mockPrismaService.user.findUnique.mockResolvedValue({ ...userRecord, password: hashedPassword });
      mockLoginTransaction();
      mockLoginStatus.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.login(loginDto)).rejects.toThrow('User is already logged in');
      expect(mockJwtService.signAsync).not.toHaveBeenCalled();
      expect(mockLoginStatus.update).not.toHaveBeenCalled();
    });
  });

  describe('generateTokens', () => {
    it('should sign access and refresh tokens with the session payload', async () => {
      mockJwtService.signAsync
        .mockResolvedValueOnce('access')
        .mockResolvedValueOnce('refresh');

      const result = await service.generateTokens(1, 'a@b.com', 'USER', 'sid');

      expect(result).toEqual({
        accessToken: 'access',
        refreshToken: 'refresh',
      });
      expect(mockJwtService.signAsync).toHaveBeenNthCalledWith(1, {
        userId: 1,
        email: 'a@b.com',
        role: 'USER',
        sessionId: 'sid',
      });
      expect(mockJwtService.signAsync).toHaveBeenNthCalledWith(
        2,
        {
          userId: 1,
          email: 'a@b.com',
          role: 'USER',
          sessionId: 'sid',
        },
        { secret: configValues.JWT_REFRESH_SECRET, expiresIn: '7d', jwtid: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i) },
      );
    });

    it('should default refresh expiry to 7d when config is absent', async () => {
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'JWT_REFRESH_EXPIRED') return undefined;
        return configValues[key];
      });
      mockJwtService.signAsync
        .mockResolvedValueOnce('access')
        .mockResolvedValueOnce('refresh');

      await service.generateTokens(1, 'a@b.com', 'USER', 'sid');

      expect(mockJwtService.signAsync).toHaveBeenNthCalledWith(
        2,
        expect.any(Object),
        { secret: configValues.JWT_REFRESH_SECRET, expiresIn: '7d', jwtid: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i) },
      );
    });
  });

  describe('createSession', () => {
    it('should persist a hashed refresh token and 7-day expiry', async () => {
      const created = { id: 'session-abc' };
      mockPrismaService.session.create.mockResolvedValue(created);

      const before = Date.now();
      const result = await service.createSession(9, 'plain-refresh');
      const after = Date.now();

      expect(result).toBe(created);
      const createArg = mockPrismaService.session.create.mock.calls[0][0];
      expect(createArg.data.userId).toBe(9);
      expect(createArg.data.tokenHash).toBe(hashToken('plain-refresh'));
      expect(createArg.data.expiresAt.getTime()).toBeGreaterThanOrEqual(
        before + 7 * 24 * 60 * 60 * 1000 - 50,
      );
      expect(createArg.data.expiresAt.getTime()).toBeLessThanOrEqual(
        after + 7 * 24 * 60 * 60 * 1000 + 50,
      );
    });
  });

  describe('refresh', () => {
    const oldRefreshToken = 'old-refresh-token';
    const validSession = {
      id: 'session-123',
      userId: 1,
      tokenHash: hashToken(oldRefreshToken),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 86_400_000),
    };

    it('should rotate tokens and replace the stored hash', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue(validSession);
      mockJwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');
      mockPrismaService.session.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.refresh(oldRefreshToken);

      expect(result).toEqual({
        accessToken: 'new-access-token',
        refreshToken: 'new-refresh-token',
      });
      expect(mockJwtService.verifyAsync).toHaveBeenCalledWith(oldRefreshToken, {
        secret: configValues.JWT_REFRESH_SECRET,
      });
      expect(mockPrismaService.session.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashToken(oldRefreshToken) },
      });
      expect(mockLoginStatus.updateMany).toHaveBeenCalledWith({
        where: { userId: 1, loginId: 'session-123', isActive: true, expiresAt: { gt: expect.any(Date) } },
        data: { expiresAt: expect.any(Date) },
      });
      expect(mockPrismaService.session.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 'session-123',
            tokenHash: hashToken(oldRefreshToken),
            revokedAt: null,
            expiresAt: { gt: expect.any(Date) },
          }),
          data: expect.objectContaining({
            tokenHash: hashToken('new-refresh-token'),
            expiresAt: expect.any(Date),
          }),
        }),
      );
    });

    it('should throw when refresh JWT verification fails', async () => {
      mockJwtService.verifyAsync.mockRejectedValue(new Error('jwt expired'));

      await expect(service.refresh(oldRefreshToken)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
      expect(mockPrismaService.session.findUnique).not.toHaveBeenCalled();
    });

    it('should throw when JWT_REFRESH_SECRET is missing', async () => {
      mockConfigService.get.mockImplementation((key: string) => {
        if (key === 'JWT_REFRESH_SECRET') return undefined;
        return configValues[key];
      });

      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'JWT_REFRESH_SECRET is missing',
      );
    });

    it('should throw when the session is missing', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue(null);

      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('should throw when the session belongs to another user', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue({
        ...validSession,
        userId: 99,
      });

      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('should throw when the session is revoked', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue({
        ...validSession,
        revokedAt: new Date(),
      });

      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('should throw when the session is expired', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue({
        ...validSession,
        expiresAt: new Date(Date.now() - 1000),
      });

      await expect(service.refresh(oldRefreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
    });

    it('should prevent reuse when another request already rotated the token', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({
        userId: 1,
        email: 'test@example.com',
        role: 'USER',
        sessionId: 'session-123',
      });
      mockPrismaService.session.findUnique.mockResolvedValue(validSession);
      mockJwtService.signAsync
        .mockResolvedValueOnce('new-access-token')
        .mockResolvedValueOnce('new-refresh-token');
      mockPrismaService.session.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.refresh(oldRefreshToken)).rejects.toEqual(
        new UnauthorizedException('Refresh token already used'),
      );
    });
    it('should reject refresh when login is no longer active', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({ userId: 1, email: 'test@example.com', role: 'USER', sessionId: 'session-123' });
      mockPrismaService.session.findUnique.mockResolvedValue(validSession);
      mockJwtService.signAsync.mockResolvedValueOnce('access').mockResolvedValueOnce('refresh');
      mockLoginStatus.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.refresh(oldRefreshToken)).rejects.toThrow('Login expired or no longer active');
      expect(mockPrismaService.session.updateMany).not.toHaveBeenCalled();
    });

    it('should reject a token belonging to a different session', async () => {
      mockJwtService.verifyAsync.mockResolvedValue({ userId: 1, email: 'test@example.com', role: 'USER', sessionId: 'different-session' });
      mockPrismaService.session.findUnique.mockResolvedValue(validSession);
      await expect(service.refresh(oldRefreshToken)).rejects.toThrow('Invalid refresh token');
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('logout', () => {
    const refreshToken = 'refresh-to-revoke';

    it('should revoke the matching session', async () => {
      mockPrismaService.session.findUnique.mockResolvedValue({
        id: 'session-123',
        userId: 1,
        revokedAt: null,
      });
      mockPrismaService.session.updateMany.mockResolvedValue({ count: 1 });

      const result = await service.logout(refreshToken);

      expect(result).toEqual({ message: 'Logged out successfully' });
      expect(mockPrismaService.session.findUnique).toHaveBeenCalledWith({
        where: { tokenHash: hashToken(refreshToken) },
      });
      expect(mockLoginStatus.updateMany).toHaveBeenCalledWith({
        where: { userId: 1, loginId: 'session-123', isActive: true },
        data: { isActive: false, loginId: null, expiresAt: null },
      });
      expect(mockPrismaService.session.updateMany).toHaveBeenCalledWith({
        where: { id: 'session-123', tokenHash: hashToken(refreshToken), revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('should throw when the session does not exist', async () => {
      mockPrismaService.session.findUnique.mockResolvedValue(null);

      await expect(service.logout(refreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });

    it('should throw when the session is already revoked', async () => {
      mockPrismaService.session.findUnique.mockResolvedValue({
        id: 'session-123',
        revokedAt: new Date(),
      });

      await expect(service.logout(refreshToken)).rejects.toThrow(
        'Invalid refresh token',
      );
      expect(mockPrismaService.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('logoutAll', () => {
    it('should revoke every active session for the user', async () => {
      mockPrismaService.session.updateMany.mockResolvedValue({ count: 3 });

      const result = await service.logoutAll(42);

      expect(result).toEqual({
        message: 'Logged out from all devices successfully',
        revokedSessions: 3,
      });
      expect(mockPrismaService.session.updateMany).toHaveBeenCalledWith({
        where: { userId: 42, revokedAt: null },
        data: { revokedAt: expect.any(Date) },
      });
    });

    it('should report zero when the user has no active sessions', async () => {
      mockPrismaService.session.updateMany.mockResolvedValue({ count: 0 });

      const result = await service.logoutAll(42);

      expect(result.revokedSessions).toBe(0);
    });
  });
});
