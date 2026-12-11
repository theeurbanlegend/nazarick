import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../../src/database/data-source';
import './env';

export default async function globalSetup(): Promise<void> {
  const dataSource = new DataSource(
    buildDataSourceOptions(process.env.TEST_DATABASE_URL as string),
  );
  await dataSource.initialize();
  try {
    await dataSource.dropDatabase();
    await dataSource.runMigrations();
  } finally {
    await dataSource.destroy();
  }
}
