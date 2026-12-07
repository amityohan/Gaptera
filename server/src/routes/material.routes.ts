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
import { createLearningSessionController } from '../controllers/learningSession.controller.js';
import { createPalaceAssignmentController } from '../controllers/palaceAssignment.controller.js';
import { createStructuringController } from '../controllers/structuring.controller.js';
import {
  assignMaterialSubjectHandler,
  setMaterialRepresentativePalaceTopicHandler,
} from '../controllers/subject.controller.js';
import {
  getMaterialVisualImageHandler,
  listMaterialVisualsHandler,
} from '../controllers/visualAsset.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';
import { uploadPdfMiddleware } from '../middleware/upload.middleware.js';
import {
  learningSessionService,
  type LearningSessionService,
} from '../services/learning/learningSession.service.js';
import {
  contentStructuringService,
  type ContentStructuringService,
} from '../services/structuring/contentStructuring.service.js';

export function createMaterialRoutes(
  structuringService: ContentStructuringService = contentStructuringService,
  learningService: LearningSessionService = learningSessionService,
): Router {
  const materialRoutes = Router();
  const structuringController =
    createStructuringController(structuringService);
  const learningController =
    createLearningSessionController(learningService);
  const palaceController = createPalaceAssignmentController();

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
  materialRoutes.patch(
    '/:id/subject',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    assignMaterialSubjectHandler,
  );
  materialRoutes.patch(
    '/:id/palace/representative-topic',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    setMaterialRepresentativePalaceTopicHandler,
  );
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
  materialRoutes.get(
    '/:id/visuals',
    requireAuth,
    requireDatabase,
    listMaterialVisualsHandler,
  );
  materialRoutes.get(
    '/:id/visuals/:visualId/image',
    requireAuth,
    requireDatabase,
    getMaterialVisualImageHandler,
  );
  materialRoutes.post(
    '/:id/structure',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    structuringController.structureMaterialHandler,
  );
  materialRoutes.get(
    '/:id/structure/status',
    requireAuth,
    requireDatabase,
    structuringController.getStructuringStatusHandler,
  );
  materialRoutes.get(
    '/:id/structure',
    requireAuth,
    requireDatabase,
    structuringController.getMaterialStructureHandler,
  );
  materialRoutes.get(
    '/:id/topics/:topicId',
    requireAuth,
    requireDatabase,
    structuringController.getMaterialTopicHandler,
  );
  materialRoutes.patch(
    '/:id/topics/:topicId',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    structuringController.updateMaterialTopicHandler,
  );
  materialRoutes.get(
    '/:id/concepts/:conceptId',
    requireAuth,
    requireDatabase,
    structuringController.getMaterialConceptHandler,
  );
  materialRoutes.patch(
    '/:id/concepts/:conceptId',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    structuringController.updateMaterialConceptHandler,
  );
  materialRoutes.post(
    '/:id/learning-sessions',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    learningController.createLearningSessionHandler,
  );
  materialRoutes.get(
    '/:id/learning-sessions',
    requireAuth,
    requireDatabase,
    learningController.listMaterialLearningSessionsHandler,
  );
  materialRoutes.get(
    '/:id/learning-progress',
    requireAuth,
    requireDatabase,
    learningController.getMaterialLearningProgressHandler,
  );
  materialRoutes.get(
    '/:id/palace/assignments',
    requireAuth,
    requireDatabase,
    palaceController.listPalaceAssignmentsHandler,
  );
  materialRoutes.put(
    '/:id/palace/assignments',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    palaceController.upsertPalaceAssignmentHandler,
  );
  materialRoutes.delete(
    '/:id/palace/assignments/:assignmentId',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    palaceController.deletePalaceAssignmentHandler,
  );
  materialRoutes.put(
    '/:id/palace/rooms/:topicId',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    palaceController.setPalaceRoomEnvironmentHandler,
  );
  materialRoutes.delete(
    '/:id',
    verifyOrigin,
    requireAuth,
    requireDatabase,
    deleteMaterialHandler,
  );

  return materialRoutes;
}

export default createMaterialRoutes();
