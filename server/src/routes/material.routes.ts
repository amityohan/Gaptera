import { Router } from 'express';
import {
  deleteMaterialHandler,
  downloadMaterialHandler,
  getMaterialHandler,
  getMaterialPagesHandler,
  listMaterialsHandler,
  processMaterialHandler,
  uploadMaterialHandler,
} from '../controllers/material.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';
import { uploadPdfMiddleware } from '../middleware/upload.middleware.js';

const materialRoutes = Router();

materialRoutes.post(
  '/',
  verifyOrigin,
  requireAuth,
  requireDatabase,
  uploadPdfMiddleware,
  uploadMaterialHandler,
);
materialRoutes.get('/', requireAuth, requireDatabase, listMaterialsHandler);
materialRoutes.get('/:id', requireAuth, requireDatabase, getMaterialHandler);
materialRoutes.post(
  '/:id/process',
  verifyOrigin,
  requireAuth,
  requireDatabase,
  processMaterialHandler,
);
materialRoutes.get(
  '/:id/pages',
  requireAuth,
  requireDatabase,
  getMaterialPagesHandler,
);
materialRoutes.get(
  '/:id/download',
  requireAuth,
  requireDatabase,
  downloadMaterialHandler,
);
materialRoutes.delete(
  '/:id',
  verifyOrigin,
  requireAuth,
  requireDatabase,
  deleteMaterialHandler,
);

export default materialRoutes;
