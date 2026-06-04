import express from 'express';
import * as grizzlyController from '../controllers/grizzlySmsController.js';
import { protect } from '../middleware/authMiddleware.js';

const router = express.Router();

// Public webhook for Grizzly SMS
router.post('/push', grizzlyController.pushSms);

// Protected routes for users
router.get('/services', protect, grizzlyController.getServices);
router.post('/number', protect, grizzlyController.getNumber);
router.post('/finish', protect, grizzlyController.finishActivation);

export default router;
