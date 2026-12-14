import { closeDatabase, pingDatabase } from '../config/db';
import { ApiError } from '../errors/api-error';

async function main() {
  try {
    console.log('MongoDB ping succeeded for ' + await pingDatabase());
  } catch (error) {
    const reason = error instanceof ApiError ? error.message : (error instanceof Error ? error.name : 'UnknownError');
    console.error('MongoDB ping failed. ' + reason);
    process.exitCode = 1;
  } finally {
    await closeDatabase();
  }
}

void main();
