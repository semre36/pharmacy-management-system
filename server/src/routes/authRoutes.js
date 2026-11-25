import { Router } from 'express';

import authController, { uploadAvatar } from '../controllers/authController.js';
import authValidator from '../validators/authValidator.js';
import authenticate from '../middleware/authenticate.js';

const router = Router();

router.post('/auth/login', authValidator.validateLogin, authController.login);
router.post('/auth/logout', authController.logout);
router.get('/auth/me', authenticate, authController.me);
router.put('/auth/profile', authenticate, authController.updateProfile);
router.post('/auth/change-password', authenticate, authController.changePassword);
router.post('/auth/context', authenticate, authController.switchContext);

// Profile photo upload — POST /auth/profile/photo  (multipart/form-data, field: photo)
router.post('/auth/profile/photo', authenticate, uploadAvatar, authController.uploadPhoto);

// Remove photo — DELETE /auth/profile/photo
router.delete('/auth/profile/photo', authenticate, authController.removePhoto);

export default router;
