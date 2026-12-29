
import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { PrismaService } from '../../prisma/prisma.service';
import type { JwtPayload } from '../interfaces/interface.jwt-payload';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  const mockPrismaService = {
    session: {
      findUnique: jest.fn(),
    },
  };

  const mockConfigService = {
    get: jest.fn(),
  };

  const payload: JwtPayload = {
    userId: 1,
    email: 'test@example.com',
    role: 'USER',
    sessionId: 'session-123',
  };

  const createValidSession = () => ({
    id: 'session-123',
    userId: 1,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 60_000),
    user: {
      loginStatus: {
        isActive: true,
        loginId: 'session-123',
        expiresAt: new Date(Date.now() + 60_000),
      },
    },
  });

  beforeEach(async () => {
    jest.resetAllMocks();

    mockConfigService.get.mockImplementation(
      (key: string) =>
        key === 'JWT_SECRET'
          ? 'test-access-secret'
          : undefined,
    );

    const module: TestingModule =
      await Test.createTestingModule({
        providers: [
          JwtStrategy,
          {
            provide: ConfigService,
            useValue: mockConfigService,
          },
          {
            provide: PrismaService,
            useValue: mockPrismaService,
          },
        ],
      }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
  });

  // CONFIGURATION VALIDATION

  it('should throw when JWT_SECRET is missing at construction', () => {
    const emptyConfig = {
      get: jest.fn().mockReturnValue(undefined),
    };

    expect(
      () =>
        new JwtStrategy(
          emptyConfig as unknown as ConfigService,
          mockPrismaService as unknown as PrismaService,
        ),
    ).toThrow(
      'JWT_SECRET is missing from environment variables',
    );
  });

  // SUCCESSFUL VALIDATION

  it('should return the user identity for a valid session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue(
      createValidSession(),
    );

    await expect(strategy.validate(payload)).resolves.toEqual({
      userId: 1,
      email: 'test@example.com',
      role: 'USER',
      sessionId: 'session-123',
    });

    expect(
      mockPrismaService.session.findUnique,
    ).toHaveBeenCalledWith({
      where: {
        id: 'session-123',
      },
      include: {
        user: {
          include: {
            loginStatus: true,
          },
        },
      },
    });
  });

  // SESSION VALIDATION

  it('should reject payloads without a sessionId', async () => {
    const invalid = {
      ...payload,
      sessionId: '',
    };

    await expect(
      strategy.validate(invalid),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    await expect(
      strategy.validate(invalid),
    ).rejects.toThrow('Invalid session');

    expect(
      mockPrismaService.session.findUnique,
    ).not.toHaveBeenCalled();
  });

  it('should reject when the session does not exist', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue(
      null,
    );

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow('Session expired or revoked');
  });

  it('should reject when the session belongs to another user', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      ...createValidSession(),
      userId: 99,
    });

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow('Session expired or revoked');
  });

  it('should reject a revoked session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      ...createValidSession(),
      revokedAt: new Date(),
    });

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow('Session expired or revoked');
  });

  it('should reject an expired session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      ...createValidSession(),
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow('Session expired or revoked');
  });

  // SINGLE-DEVICE LOGIN VALIDATION

  it('should reject when login status does not exist', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      ...createValidSession(),
      user: {
        loginStatus: null,
      },
    });

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow(
      'Login expired or no longer active',
    );
  });

  it('should reject when login is inactive', async () => {
    const session = createValidSession();

    session.user.loginStatus.isActive = false;

    mockPrismaService.session.findUnique.mockResolvedValue(
      session,
    );

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow(
      'Login expired or no longer active',
    );
  });

  it('should reject when another session owns the active login', async () => {
    const session = createValidSession();

    session.user.loginStatus.loginId = 'another-session';

    mockPrismaService.session.findUnique.mockResolvedValue(
      session,
    );

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow(
      'Login expired or no longer active',
    );
  });

  it('should reject when login expiry is missing', async () => {
    const session = createValidSession();

    mockPrismaService.session.findUnique.mockResolvedValue({
      ...session,
      user: {
        loginStatus: {
          ...session.user.loginStatus,
          expiresAt: null,
        },
      },
    });

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow(
      'Login expired or no longer active',
    );
  });

  it('should reject when the active login has expired', async () => {
    const session = createValidSession();

    session.user.loginStatus.expiresAt =
      new Date(Date.now() - 1000);

    mockPrismaService.session.findUnique.mockResolvedValue(
      session,
    );

    await expect(
      strategy.validate(payload),
    ).rejects.toThrow(
      'Login expired or no longer active',
    );
  });
});
