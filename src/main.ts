import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { randomUUID } from 'node:crypto';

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

  app.useLogger(app.get(Logger));
  const fastify = app.getHttpAdapter().getInstance();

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
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strips properties not defined in the DTO
      forbidNonWhitelisted: true, // Rejects unknown extra fields with 400 Bad Request
      transform: true, // Converts payloads into DTO class instances (and primitives when possible)
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  const configService = app.get(ConfigService);
  app.enableCors({
    origin: configService.get<string>('FRONTEND_URL'),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
    exposedHeaders: ['x-request-id', 'x-correlation-id'],
  });
  // Note: Fastify defaults to 127.0.0.1; pass '0.0.0.0' if running in Docker/containers
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
