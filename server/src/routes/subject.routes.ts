import { Router } from 'express';
import {
  addMaterialsToSubjectHandler,
  createSubjectHandler,
  deleteSubjectHandler,
  getSubjectDetailHandler,
  listSubjectsHandler,
  removeMaterialFromSubjectHandler,
  updateSubjectHandler,
} from '../controllers/subject.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';

const subjectRoutes = Router();

subjectRoutes.get('/', requireAuth, listSubjectsHandler);
subjectRoutes.post('/', verifyOrigin, requireAuth, createSubjectHandler);
subjectRoutes.get('/:id', requireAuth, getSubjectDetailHandler);
subjectRoutes.patch('/:id', verifyOrigin, requireAuth, updateSubjectHandler);
subjectRoutes.delete('/:id', verifyOrigin, requireAuth, deleteSubjectHandler);
subjectRoutes.post(
  '/:id/materials',
  verifyOrigin,
  requireAuth,
  addMaterialsToSubjectHandler,
);
subjectRoutes.delete(
  '/:id/materials/:materialId',
  verifyOrigin,
  requireAuth,
  removeMaterialFromSubjectHandler,
);

export default subjectRoutes;
