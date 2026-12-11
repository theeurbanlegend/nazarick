import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { DevService } from '../modules/dev/dev.service';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const result = await app.get(DevService).seed();
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    await app.close();
  }
}

void main();
