import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import * as Joi from 'joi';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { TasksModule } from './tasks/tasks.module';
import { HealthModule } from './health/health.module';

import { HttpExceptionFilter } from './common/http-exception.filter';
import { PrismaExceptionFilter } from './common/filters/prisma-exception.filter';
import { MetricsModule } from './metrics/metrics.module';
import { RedisModule } from './redis/redis.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validationSchema: Joi.object({
        DATABASE_URL: Joi.string().required(),

        JWT_SECRET: Joi.string().min(32).required(),
        JWT_REFRESH_SECRET: Joi.string().min(32).required(),

        JWT_EXPIRED: Joi.string().default('15m'),
        JWT_REFRESH_EXPIRED: Joi.string().default('7d'),

        FRONTEND_URL: Joi.string().required(),
        REDIS_HOST: Joi.string().required(),
        REDIS_PORT: Joi.number().port().default(6379),
        REDIS_TTL: Joi.number().integer().min(1).default(60),
        LOG_LEVEL: Joi.string()
          .valid('trace', 'debug', 'info', 'warn', 'error', 'fatal')
          .default(process.env.NODE_ENV === 'production' ? 'info' : 'debug'),
      }),
    }),

    // Global rate limiting
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),

    UsersModule,
    AuthModule,
    TasksModule,
    HealthModule,

    // Structured logging
    LoggerModule.forRoot({
      pinoHttp: {
        level:
          process.env.LOG_LEVEL ??
          (process.env.NODE_ENV === 'production' ? 'info' : 'debug'),

        customProps: (req) => ({
          correlationId: req.headers['x-correlation-id'] ?? req.id,
        }),
        serializers: {
          req: (req) => ({
            id: req.id,
            method: req.method,
            url: req.url?.split('?')[0],
          }),

          res: (res) => ({
            statusCode: res.statusCode,
          }),
        },
        customLogLevel: (req, res, err) => {
          if (err || res.statusCode >= 500) {
            return 'error';
          }

          if (res.statusCode >= 400) {
            return 'warn';
          }

          if (
            req.method === 'GET' &&
            req.url === '/health' &&
            res.statusCode === 200
          ) {
            return 'silent';
          }

          return 'info';
        },
        redact: {
          paths: [
            'req.headers.authorization',
            'req.headers.cookie',
            'req.headers["x-api-key"]',
            'res.headers["set-cookie"]',
            'req.body.password',
            'req.body.refreshToken',
            'req.body.accessToken',
          ],
          censor: '[REDACTED]',
        },

        transport:
          process.env.NODE_ENV !== 'production'
            ? {
                target: 'pino-pretty',
                options: {
                  colorize: true,
                  singleLine: true,
                },
              }
            : undefined,
      },
    }),

    MetricsModule,

    RedisModule,
  ],

  controllers: [AppController],

  providers: [
    AppService,

    // Global rate limiter
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },

    // Catch-all exception filter
    {
      provide: APP_FILTER,
      useClass: HttpExceptionFilter,
    },

    // Specific database exception filter
    {
      provide: APP_FILTER,
      useClass: PrismaExceptionFilter,
    },
  ],
})
export class AppModule {}
