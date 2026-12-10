import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import multer from 'multer';
import env from '../config/env.js';
import authService, { resolveUserOrgId } from '../services/authService.js';
import auditService from '../services/auditService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AVATARS_DIR = path.resolve(__dirname, '../../uploads/avatars');

// Ensure avatars directory exists on startup
fs.mkdir(AVATARS_DIR, { recursive: true }).catch(() => {});

// Multer storage — save as <userId>.<ext>, replace on re-upload
const avatarStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, AVATARS_DIR),
  filename: (req, file, cb) => {
    // Normalise .jpg / .jpeg → always store as .jpg
    let ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.jpeg') ext = '.jpg';
    if (!ext) ext = '.jpg';
    cb(null, `${req.user.id}${ext}`);
  },
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    // Accept image/jpg (non-standard) and image/jpeg as well as png/webp/gif
    const allowed = /^image\/(jpeg|jpg|png|webp|gif)$/;
    if (!allowed.test(file.mimetype)) {
      return cb(new Error('Only JPEG, PNG, WebP, or GIF images are allowed'));
    }
    cb(null, true);
  },
}).single('photo');

export const uploadAvatar = avatarUpload;

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    path: '/',
    maxAge: parseExpiryToMs(env.auth.jwtExpiresIn),
  };
}

/** Supports values like '8h', '30m', '1d', '3600'. */
function parseExpiryToMs(value) {
  const match = /^(\d+)([smhd])?$/.exec(String(value).trim());
  if (!match) return 8 * 60 * 60 * 1000;
  const n = Number.parseInt(match[1], 10);
  const unit = match[2] || 's';
  const factor = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[unit];
  return n * factor;
}

async function login(req, res, next) {
  try {
    const { user, token } = await authService.login(req.body, req.ip);
    res.cookie(env.auth.cookieName, token, cookieOptions());
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

function logout(req, res) {
  if (req.user) {
    resolveUserOrgId(req.user.id).then((orgId) => {
      auditService.log({
        organizationId: orgId,
        actorUserId: req.user.id,
        action: 'auth.logout',
        resourceType: 'auth',
        resourceId: req.user.id,
        outcome: 'success',
        ipAddress: req.ip,
      }).catch(() => {});
    }).catch(() => {});
  }

  // Invalidate the client's authentication state by clearing the cookie.
  res.clearCookie(env.auth.cookieName, {
    httpOnly: true,
    sameSite: env.auth.cookieSameSite,
    secure: env.auth.cookieSecure,
    path: '/',
  });
  res.status(200).json({ success: true, data: { message: 'Logged out' } });
}

function me(req, res) {
  res.status(200).json({ success: true, data: { user: req.user } });
}

async function updateProfile(req, res, next) {
  try {
    const user = await authService.updateProfile(req.user.id, req.body);
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const result = await authService.changePassword(req.user.id, req.body);
    res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function switchContext(req, res, next) {
  try {
    const { branchId } = req.body;
    const { user, token } = await authService.setActiveContext(req.user.id, branchId);
    res.cookie(env.auth.cookieName, token, cookieOptions());
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

async function uploadPhoto(req, res, next) {
  try {
    if (!req.file) {
      return next(new (await import('../errors/AppError.js')).default('No file uploaded', { statusCode: 400, code: 'VALIDATION_FAILED' }));
    }
    const photoUrl = `/uploads/avatars/${req.file.filename}`;
    const user = await authService.updateProfilePhoto(req.user.id, photoUrl);

    // Delete any old photo files with a different extension
    const extensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    for (const ext of extensions) {
      const candidate = path.join(AVATARS_DIR, `${req.user.id}${ext}`);
      // Use resolved paths for comparison to handle .jpg / .jpeg normalisation
      if (path.resolve(candidate) !== path.resolve(req.file.path)) {
        await fs.unlink(candidate).catch(() => {});
      }
    }

    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

async function removePhoto(req, res, next) {
  try {
    // Delete every avatar file for this user
    const extensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    for (const ext of extensions) {
      await fs.unlink(path.join(AVATARS_DIR, `${req.user.id}${ext}`)).catch(() => {});
    }
    const user = await authService.updateProfilePhoto(req.user.id, null);
    res.status(200).json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export default { login, logout, me, updateProfile, changePassword, switchContext, uploadPhoto, removePhoto };
