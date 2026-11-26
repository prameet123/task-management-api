import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/http-exception.filter';
import 'dotenv/config';
async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter(),
  );
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // Strips properties not defined in the DTO
      forbidNonWhitelisted: true, // Rejects unknown extra fields with 400 Bad Request
      transform: true, // Converts payloads into DTO class instances (and primitives when possible)
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  // Note: Fastify defaults to 127.0.0.1; pass '0.0.0.0' if running in Docker/containers
  await app.listen(process.env.PORT ?? 3000, '0.0.0.0');
}
bootstrap();
