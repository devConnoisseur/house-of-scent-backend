import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  app.setGlobalPrefix('api/v1');
  app.use(helmet({ contentSecurityPolicy: false }));
  app.enableCors({
    origin: (config.get<string>('CORS_ORIGINS') ?? 'http://localhost:3000')
      .split(',').map(value => value.trim()),
    credentials: false,
  });
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));
  // Static HTML shell contains no sensitive data. All inventory data is fetched via
  // authenticated API endpoints and checked against current database permissions.
  app.useStaticAssets(resolve(process.cwd(), 'public'));
  const configSwagger = new DocumentBuilder()
    .setTitle('House of Scent Inventory API')
    .setDescription('Admin-only product catalog, branches, inventory and stock audit trail')
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, configSwagger));
  await app.listen(Number(config.get<string>('PORT') ?? 3000));
}
void bootstrap();
