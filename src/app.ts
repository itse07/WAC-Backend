import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { env } from './config/env';
import { ApiError } from './errors/api-error';
import { handleError } from './middleware/error.middleware';
import { router } from './routes';
import { failure } from './views/api.view';

const app = express();
app.disable('x-powered-by');
if (process.env.VERCEL === '1') app.set('trust proxy', 1);
app.set('query parser', 'simple');

app.use(helmet());
const origins = new Set(env.CORS_ORIGINS);
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.has(origin)) return callback(null, true);
    callback(new ApiError(403, 'This browser origin is not permitted.', 'ORIGIN_FORBIDDEN'));
  },
  methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
}));
app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use('/api', rateLimit({
  windowMs: 60_000, limit: 240, standardHeaders: 'draft-8', legacyHeaders: false,
  handler: (_req, res) => { res.status(429).json(failure('Too many requests.', 'RATE_LIMIT')); },
}));
app.use(express.json({ limit: '64kb' }));

app.use('/api', router);
app.use((_req, _res, next) => next(new ApiError(404, 'Route not found.', 'NOT_FOUND')));
app.use(handleError);

export default app;
