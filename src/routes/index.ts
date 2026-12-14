import { Router } from 'express';
import { readyDatabase } from '../config/db';
import { registerAccountsRoutes } from './accounts.routes';
import { registerAssistanceRoutes } from './assistance.routes';
import { registerAuthRoutes } from './auth.routes';
import { registerBeneficiariesRoutes } from './beneficiaries.routes';
import { registerCentersRoutes } from './centers.routes';
import { createEndpointRegistry } from './endpoint';
import { registerFinanceRoutes } from './finance.routes';
import { registerHealthRoutes } from './health.routes';
import { registerProgramsRoutes } from './programs.routes';
import { registerReportsRoutes } from './reports.routes';

export const router = Router();
const { endpoint, endpointCatalog } = createEndpointRegistry(router);

registerHealthRoutes(router);
router.use(async (_req, _res, next) => {
  await readyDatabase();
  next();
});

registerAuthRoutes(endpoint);
registerAccountsRoutes(endpoint);
registerCentersRoutes(endpoint);
registerBeneficiariesRoutes(endpoint);
registerProgramsRoutes(endpoint);
registerFinanceRoutes(endpoint);
registerAssistanceRoutes(endpoint);
registerReportsRoutes(endpoint);

export { endpointCatalog };
