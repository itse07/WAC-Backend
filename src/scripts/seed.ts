import { resolve } from 'node:path';
import { closeDatabase } from '../config/db';
import { ApiError } from '../errors/api-error';
import { seedDemo } from './demo';

async function main() {
  const credentialsPath = resolve('DEMO_CREDENTIALS.local.md');
  try {
    const result = await seedDemo(credentialsPath);
    console.log(JSON.stringify(result, null, 2));
    console.log('Demo credentials file: ' + credentialsPath);
  } catch (error) {
    const description = error instanceof ApiError ? error.message : (error instanceof Error ? error.name : 'UnknownError');
    console.error('Seed failed. ' + description);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

void main();
