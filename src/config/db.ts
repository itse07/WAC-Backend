import mongoose, { type ClientSession } from 'mongoose';
import { collections } from '../models';
import { ApiError } from '../errors/api-error';
import { env } from './env';

const databaseName = 'wac_db';
let connection: Promise<typeof mongoose> | undefined;
let readiness: Promise<void> | undefined;

function connect() {
  if (env.MONGODB_URI.includes('<DATABASE_PASSWORD>')) {
    throw new ApiError(503, 'The database connection is awaiting configuration.', 'DATABASE_NOT_CONFIGURED');
  }
  return connection ??= mongoose.connect(env.MONGODB_URI, {
    dbName: databaseName, autoIndex: false, autoCreate: false, maxPoolSize: 8,
    minPoolSize: 0, maxIdleTimeMS: 60_000, serverSelectionTimeoutMS: 5000,
  }).catch(error => {
    connection = undefined;
    throw error;
  });
}

export async function pingDatabase() {
  const client = await connect();
  const database = client.connection.db!;
  await database.command({ ping: 1 });
  return database.databaseName;
}

export async function readyDatabase() {
  try {
    await connect();
    readiness ??= Promise.all(collections.map(async (collection) => {
      await collection.createCollection();
      await collection.createIndexes();
    })).then(() => undefined).catch(error => {
      readiness = undefined;
      throw error;
    });
    await readiness;
  } catch {
    throw new ApiError(503, 'Database unavailable or database indexes could not be initialized.', 'DATABASE_UNAVAILABLE');
  }
}

export async function closeDatabase() {
  await mongoose.disconnect();
  readiness = undefined;
  connection = undefined;
}

export function transaction<T>(work: (session: ClientSession) => Promise<T>) {
  return mongoose.connection.transaction(work, {
    readPreference: 'primary', readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' },
  });
}
