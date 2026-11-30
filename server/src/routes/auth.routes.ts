import { Router } from 'express';
import {
  login,
  logout,
  me,
  register,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { requireDatabase } from '../middleware/database.middleware.js';
import { verifyOrigin } from '../middleware/origin.middleware.js';

const authRoutes = Router();

authRoutes.post('/register', verifyOrigin, requireDatabase, register);
authRoutes.post('/login', verifyOrigin, requireDatabase, login);
authRoutes.post('/logout', verifyOrigin, logout);
authRoutes.get('/me', requireAuth, requireDatabase, me);

export default authRoutes;
