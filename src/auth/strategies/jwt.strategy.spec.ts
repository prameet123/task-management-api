import { UnauthorizedException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtPayload } from '../interfaces/interface.jwt-payload';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  const mockPrismaService = {
    session: {
      findUnique: jest.fn(),
    },
  };

  const mockConfigService = {
    get: jest.fn((key: string) =>
      key === 'JWT_SECRET' ? 'test-access-secret' : undefined,
    ),
  };

  const payload: JwtPayload = {
    userId: 1,
    email: 'test@example.com',
    role: 'USER',
    sessionId: 'session-123',
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockConfigService.get.mockImplementation((key: string) =>
      key === 'JWT_SECRET' ? 'test-access-secret' : undefined,
    );

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        { provide: ConfigService, useValue: mockConfigService },
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
  });

  it('should throw when JWT_SECRET is missing at construction', () => {
    const emptyConfig = { get: jest.fn().mockReturnValue(undefined) };

    expect(
      () =>
        new JwtStrategy(
          emptyConfig as unknown as ConfigService,
          mockPrismaService as unknown as PrismaService,
        ),
    ).toThrow('JWT_SECRET is missing from environment variables');
  });

  it('should return the user identity for a valid session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 1,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(strategy.validate(payload)).resolves.toEqual({
      userId: 1,
      email: 'test@example.com',
      role: 'USER',
      sessionId: 'session-123',
    });
    expect(mockPrismaService.session.findUnique).toHaveBeenCalledWith({
      where: { id: 'session-123' },
    });
  });

  it('should reject payloads without a sessionId', async () => {
    const invalid = { ...payload, sessionId: '' };

    await expect(strategy.validate(invalid)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(strategy.validate(invalid)).rejects.toThrow('Invalid session');
    expect(mockPrismaService.session.findUnique).not.toHaveBeenCalled();
  });

  it('should reject when the session does not exist', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue(null);

    await expect(strategy.validate(payload)).rejects.toThrow(
      'Session expired or revoked',
    );
  });

  it('should reject when the session belongs to another user', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 99,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(strategy.validate(payload)).rejects.toThrow(
      'Session expired or revoked',
    );
  });

  it('should reject a revoked session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 1,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(strategy.validate(payload)).rejects.toThrow(
      'Session expired or revoked',
    );
  });

  it('should reject an expired session', async () => {
    mockPrismaService.session.findUnique.mockResolvedValue({
      id: 'session-123',
      userId: 1,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 1000),
    });

    await expect(strategy.validate(payload)).rejects.toThrow(
      'Session expired or revoked',
    );
  });
});
