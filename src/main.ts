import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';
import { MetricsService } from './metrics/metrics.service';
import type { FastifyRequest } from 'fastify';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      requestIdHeader: false,
      genReqId: () => randomUUID(),
    }),
    {
      bufferLogs: true,
    },
  );

  // Structured logging
  app.useLogger(app.get(Logger));

  const fastify = app.getHttpAdapter().getInstance();

  // Request ID and correlation ID
  fastify.addHook('onRequest', (request, reply, done) => {
    const incomingCorrelationId = request.headers['x-correlation-id'];

    const correlationId =
      typeof incomingCorrelationId === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(incomingCorrelationId)
        ? incomingCorrelationId
        : request.id;

    request.headers['x-correlation-id'] = correlationId;

    reply.header('x-request-id', request.id);
    reply.header('x-correlation-id', correlationId);

    done();
  });

  // Swagger documentation
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Task Management API')
    .setDescription('API for task management')
    .setVersion('1.0')
    .addBearerAuth({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
      description: 'Enter your JWT access token',
    })
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);

  SwaggerModule.setup('api/docs', app, swaggerDocument, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });

  // Global validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Global exception filters are registered in AppModule
  // using APP_FILTER for dependency injection.

  const configService = app.get(ConfigService);

  // CORS configuration
  app.enableCors({
    origin: configService.get<string>('FRONTEND_URL'),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
    exposedHeaders: ['x-request-id', 'x-correlation-id'],
  });
  const metricsService = app.get(MetricsService);

  const requestStartTimes = new WeakMap<FastifyRequest, bigint>();

  fastify.addHook('onRequest', (request, reply, done) => {
    const route = request.routeOptions?.url;

    if (route === '/metrics' || route === '/health') {
      return done();
    }

    requestStartTimes.set(request, process.hrtime.bigint());

    metricsService.incrementActiveRequests();

    done();
  });

  fastify.addHook('onResponse', (request, reply, done) => {
    const startTime = requestStartTimes.get(request);

    if (startTime !== undefined) {
      const durationSeconds = Number(process.hrtime.bigint() - startTime) / 1e9;

      const route = request.routeOptions?.url ?? 'unknown';

      metricsService.recordHttpRequest(
        request.method,
        route,
        reply.statusCode,
        durationSeconds,
      );

      metricsService.decrementActiveRequests();

      requestStartTimes.delete(request);
    }

    done();
  });

  fastify.addHook('onRequestAbort', (request, done) => {
    if (requestStartTimes.delete(request)) {
      metricsService.decrementActiveRequests();
    }

    done();
  });

  fastify.addHook('onTimeout', (request, reply, done) => {
    if (requestStartTimes.delete(request)) {
      metricsService.decrementActiveRequests();
    }

    done();
  });
  // Enable graceful shutdown
  app.enableShutdownHooks();
  // Start application
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}

bootstrap().catch((error) => {
  console.error('Application startup failed:', error);
  process.exit(1);
});
