// routes/numbers.js — protect on purchase, adminOnly on creation (C5)

import { Router } from 'express';
import { getNumbers, createNumber, purchaseNumber, getMyNumbers, getNumberById } from '../controllers/numberController.js';
import { protect, adminOnly } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/', getNumbers);                                  // Public — browse catalog
router.get('/my-numbers', protect, getMyNumbers);             // Auth required — fetch user's numbers
router.get('/:id', protect, getNumberById);                    // Auth required — fetch specific number
router.post('/', protect, adminOnly, createNumber);           // Admin only — add inventory
router.post('/purchase', protect, purchaseNumber);            // Auth required — buy number

export default router;
