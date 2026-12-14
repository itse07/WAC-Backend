import app from './app';
import { closeDatabase } from './config/db';
import { env } from './config/env';

const server = app.listen(env.PORT, '0.0.0.0', () => console.log('WAC Backend listening on port ' + env.PORT + '.'));

function stop() {
  server.close(() => {
    closeDatabase().catch(() => {
      console.error('The database connection could not close cleanly.');
      process.exitCode = 1;
    });
  });
}

process.once('SIGINT', stop);
process.once('SIGTERM', stop);
