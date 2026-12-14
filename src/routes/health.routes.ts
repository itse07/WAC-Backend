import type { Router } from 'express';
import { health } from '../controllers/health.controller';

export function registerHealthRoutes(router: Router) {
  router.get('/health', health);
}
