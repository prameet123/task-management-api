import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly client: Redis;

  constructor(
    private readonly configService: ConfigService,

    @InjectPinoLogger(RedisService.name)
    private readonly logger: PinoLogger,
  ) {
    this.client = new Redis({
      host: this.configService.getOrThrow<string>('REDIS_HOST'),
      port: this.configService.get<number>('REDIS_PORT', 6379),
      lazyConnect: true,
      connectTimeout: 5000,
      commandTimeout: 2000,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,

      retryStrategy: (times) => {
        return Math.min(times * 200, 3000);
      },
    });

    this.client.on('ready', () => {
      this.logger.info('Redis connection ready');
    });

    this.client.on('error', (error) => {
      this.logger.warn({ errorType: error.name }, 'Redis connection error');
    });

    this.client.on('reconnecting', () => {
      this.logger.warn('Redis reconnecting');
    });
  }

  async onModuleInit(): Promise<void> {
    try {
      await this.client.connect();
    } catch {
      this.logger.warn('Redis unavailable during application startup');
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.logger.info('Closing Redis connection');

    try {
      if (this.client.status === 'ready') {
        await this.client.quit();
      } else {
        this.client.disconnect();
      }

      this.logger.info('Redis connection closed');
    } catch {
      this.logger.warn('Redis graceful shutdown failed');

      this.client.disconnect();
    }
  }

  getClient(): Redis {
    return this.client;
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }
  async get<T>(key: string): Promise<T | null> {
    try {
      const value = await this.client.get(key);

      if (value === null) {
        return null;
      }

      return JSON.parse(value) as T;
    } catch (error) {
      this.logger.warn(
        {
          operation: 'GET',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        },
        'Redis cache read failed',
      );

      return null;
    }
  }

  async set<T>(key: string, value: T, ttl?: number): Promise<boolean> {
    try {
      const expiration = ttl ?? this.configService.get<number>('REDIS_TTL', 60);

      await this.client.set(key, JSON.stringify(value), 'EX', expiration);

      return true;
    } catch (error) {
      this.logger.warn(
        {
          operation: 'SET',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        },
        'Redis cache write failed',
      );

      return false;
    }
  }

  async del(key: string): Promise<boolean> {
    try {
      const deletedCount = await this.client.del(key);

      this.logger.debug({ deletedCount }, 'Redis DEL completed');

      return true;
    } catch (error) {
      this.logger.warn(
        {
          operation: 'DEL',
          errorType: error instanceof Error ? error.name : 'UnknownError',
        },
        'Redis cache deletion failed',
      );

      return false;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      return (await this.client.exists(key)) === 1;
    } catch {
      return false;
    }
  }
}
