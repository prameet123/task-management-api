
import { Test, TestingModule } from '@nestjs/testing';
import {
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { HealthController } from './health.controller';
import { PrismaService } from '../prisma/prisma.service';

describe('HealthController', () => {
  let controller: HealthController;

  const mockHealthCheckService = {
    check: jest.fn(),
  };

  const mockPrismaHealthIndicator = {
    pingCheck: jest.fn(),
  };

  const mockPrismaService = {};

  beforeEach(async () => {
    jest.resetAllMocks();

    const module: TestingModule =
      await Test.createTestingModule({
        controllers: [HealthController],
        providers: [
          {
            provide: HealthCheckService,
            useValue: mockHealthCheckService,
          },
          {
            provide: PrismaHealthIndicator,
            useValue: mockPrismaHealthIndicator,
          },
          {
            provide: PrismaService,
            useValue: mockPrismaService,
          },
        ],
      }).compile();

    controller = module.get<HealthController>(
      HealthController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('should return healthy status when database is available', async () => {
    const databaseStatus = {
      database: { status: 'up' },
    };

    const healthResponse = {
      status: 'ok',
      info: databaseStatus,
      error: {},
      details: databaseStatus,
    };

    mockPrismaHealthIndicator.pingCheck.mockResolvedValue(
      databaseStatus,
    );

    mockHealthCheckService.check.mockImplementation(
      async (indicators: Array<() => Promise<unknown>>) => {
        await Promise.all(
          indicators.map((indicator) => indicator()),
        );

        return healthResponse;
      },
    );

    await expect(controller.check()).resolves.toEqual(
      healthResponse,
    );

    expect(
      mockHealthCheckService.check,
    ).toHaveBeenCalledWith([expect.any(Function)]);

    expect(
      mockPrismaHealthIndicator.pingCheck,
    ).toHaveBeenCalledWith(
      'database',
      mockPrismaService,
    );
  });

  it('should propagate health check failure when database is unavailable', async () => {
    const error = new Error('Database unavailable');

    mockPrismaHealthIndicator.pingCheck.mockRejectedValue(
      error,
    );

    mockHealthCheckService.check.mockImplementation(
      async (indicators: Array<() => Promise<unknown>>) => {
        await Promise.all(
          indicators.map((indicator) => indicator()),
        );
      },
    );

    await expect(controller.check()).rejects.toThrow(
      'Database unavailable',
    );

    expect(
      mockPrismaHealthIndicator.pingCheck,
    ).toHaveBeenCalledWith(
      'database',
      mockPrismaService,
    );
  });
});
