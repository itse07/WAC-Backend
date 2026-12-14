import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config({ quiet: true });

const origin = z.string().refine((value) => {
  const parsed = URL.canParse(value) ? new URL(value) : undefined;
  return parsed?.origin === value && ['http:', 'https:'].includes(parsed.protocol);
});

const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^\s]+$/),
  SESSION_SECRET: z.string().min(32),
  SESSION_EXPIRES_IN: z.string().regex(/^[1-9]\d{0,2}[mhd]$/),
  CORS_ORIGINS: z.string().default('').transform(value => value.split(',').map(s => s.trim()).filter(Boolean))
    .pipe(z.array(origin)),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  throw new Error('Invalid environment configuration: ' + parsed.error.issues.map(issue => issue.path.join('.')).join(', '));
}
const durations = { m: 60_000, h: 3_600_000, d: 86_400_000 } as const;
const { SESSION_EXPIRES_IN: expiry } = parsed.data;
export const env = {
  ...parsed.data,
  SESSION_DURATION_MS: Number(expiry.slice(0, -1)) * durations[expiry.slice(-1) as keyof typeof durations],
};
if (env.NODE_ENV === 'production' && env.MONGODB_URI.includes('<DATABASE_PASSWORD>')) {
  throw new Error('Set the Atlas password in MONGODB_URI before starting production.');
}
