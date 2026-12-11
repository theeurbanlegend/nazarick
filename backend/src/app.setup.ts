import { INestApplication, VersioningType } from '@nestjs/common';
import helmet from 'helmet';
import { API_DEFAULT_VERSION, API_PREFIX } from './common/constants';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { createValidationPipe } from './common/util/validation';
import { AppConfig } from './config/app-config.service';

export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfig);
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: API_DEFAULT_VERSION,
  });
  app.use(helmet());
  app.enableCors({ origin: config.get('FRONTEND_BASE_URL') });
  app.useGlobalPipes(createValidationPipe());
  app.useGlobalFilters(new AllExceptionsFilter());
}
