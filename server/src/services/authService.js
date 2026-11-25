import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import env from '../config/env.js';
import authRepository from '../repositories/authRepository.js';
import userScopeRepository from '../repositories/userScopeRepository.js';
import AuthenticationError from '../errors/AuthenticationError.js';
import AppError from '../errors/AppError.js';
import authorizationService from './authorizationService.js';
import auditService from './auditService.js';
import notificationService from './notificationService.js';
import { getPool } from '../database/pool.js';

export async function resolveUserOrgId(userId) {
  try {
    const scopes = await userScopeRepository.findByUserId(userId);
    const directOrg = scopes.find((s) => s.scope_type === 'organization' && s.organization_id);
    if (directOrg) return directOrg.organization_id;

    const branchScope = scopes.find((s) => s.scope_type === 'branch' && s.branch_id);
    if (branchScope) {
      const [b] = await getPool().query('SELECT organization_id FROM branches WHERE id = ?', [branchScope.branch_id]);
      if (b[0]?.organization_id) return b[0].organization_id;
    }

    const [orgs] = await getPool().query('SELECT id FROM organizations ORDER BY id ASC LIMIT 1');
    return orgs[0]?.id || 1;
  } catch {
    return 1;
  }
}

/** Shape of the user object returned to clients — no secrets, ever. */
function toSafeUser(user) {
  return {
    id: user.id,
    name: user.name,
    profile_photo_url: user.profile_photo_url || null,
    email: user.email,
    status: user.status,
  };
}

/** Safe user plus current effective authorization info (for /auth/me). */
export async function toSafeUserWithAuthorization(user, explicitBranchId = null) {
  const pool = getPool();
  const [roles, permissions, [scopesRows], scope] = await Promise.all([
    authorizationService.getUserRoles(user.id),
    authorizationService.getUserPermissions(user.id),
    pool.query(
      `SELECT us.scope_type, us.organization_id, us.branch_id, us.warehouse_id,
              o.name as organization_name, b.name as branch_name, w.name as warehouse_name
       FROM user_scopes us
       LEFT JOIN organizations o ON o.id = us.organization_id
       LEFT JOIN branches b ON b.id = us.branch_id
       LEFT JOIN warehouses w ON w.id = us.warehouse_id
       WHERE us.user_id = ?`,
      [user.id]
    ).catch(() => [[]]),
    authorizationService.getUserScope(user.id),
  ]);

  // Determine authorized available branches
  let availableBranches = [];
  if (scope.organizationIds.size > 0) {
    const orgArr = [...scope.organizationIds];
    const [bRows] = await pool.query(
      `SELECT b.id, b.name, b.code, b.organization_id, o.name AS organization_name
       FROM branches b
       JOIN organizations o ON o.id = b.organization_id
       WHERE b.organization_id IN (${orgArr.map(() => '?').join(',')}) AND b.status = 'active'
       ORDER BY b.name ASC`,
      orgArr
    ).catch(() => [[]]);
    availableBranches = bRows;
  } else if (scope.branchIds.size > 0) {
    const brArr = [...scope.branchIds];
    const [bRows] = await pool.query(
      `SELECT b.id, b.name, b.code, b.organization_id, o.name AS organization_name
       FROM branches b
       JOIN organizations o ON o.id = b.organization_id
       WHERE b.id IN (${brArr.map(() => '?').join(',')}) AND b.status = 'active'
       ORDER BY b.name ASC`,
      brArr
    ).catch(() => [[]]);
    availableBranches = bRows;
  }

  let activeBranchId = null;
  let activeBranchName = null;
  let activeOrgId = null;
  let activeOrgName = null;

  // 1. Explicit requested branch
  if (explicitBranchId !== null && explicitBranchId !== undefined) {
    const foundBranch = availableBranches.find((b) => Number(b.id) === Number(explicitBranchId));
    if (foundBranch) {
      activeBranchId = foundBranch.id;
      activeBranchName = foundBranch.name;
      activeOrgId = foundBranch.organization_id;
      activeOrgName = foundBranch.organization_name;
    }
  }

  // 2. Assigned branch scope fallback
  if (!activeBranchId) {
    const assignedBranchScope = scopesRows?.find((s) => s.branch_id);
    if (assignedBranchScope) {
      activeBranchId = assignedBranchScope.branch_id;
      activeBranchName = assignedBranchScope.branch_name;
      activeOrgId = assignedBranchScope.organization_id;
      activeOrgName = assignedBranchScope.organization_name;
    } else if (availableBranches.length > 0) {
      // Organization-scoped user default branch
      const firstBranch = availableBranches[0];
      activeBranchId = firstBranch.id;
      activeBranchName = firstBranch.name;
      activeOrgId = firstBranch.organization_id;
      activeOrgName = firstBranch.organization_name;
    }
  }

  // 3. Resolve active organization if still missing
  if (!activeOrgId) {
    activeOrgId = scopesRows?.find((s) => s.organization_id)?.organization_id || (await resolveUserOrgId(user.id));
    if (activeOrgId) {
      const [orgRow] = await pool.query('SELECT name FROM organizations WHERE id = ? LIMIT 1', [activeOrgId]).catch(() => [[]]);
      activeOrgName = orgRow[0]?.name || null;
    }
  }

  return {
    ...toSafeUser(user),
    roles: roles.filter((r) => r.status === 'active').map((r) => ({ id: r.id, name: r.name, code: r.code })),
    permissions,
    organization_id: activeOrgId,
    branch_id: activeBranchId,
    organization_name: activeOrgName,
    branch_name: activeBranchName,
    available_branches: availableBranches,
    scopes: scopesRows || [],
  };
}

async function login({ email, password }, ipAddress = null) {
  const user = await authRepository.findByEmail(email);

  // Generic message — do not reveal whether the email exists.
  const invalid = () =>
    new AuthenticationError('Invalid email or password', 'INVALID_CREDENTIALS');

  if (!user) {
    const [defaultOrg] = await getPool().query('SELECT id FROM organizations ORDER BY id ASC LIMIT 1').catch(() => [[]]);
    const orgId = defaultOrg[0]?.id || 1;
    await auditService.log({
      organizationId: orgId,
      action: 'auth.failed_login',
      resourceType: 'auth',
      resourceId: null,
      outcome: 'failure',
      reason: 'User not found',
      details: { attemptedEmail: email },
      ipAddress,
    }).catch(() => {});
    throw invalid();
  }

  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    const orgId = await resolveUserOrgId(user.id);
    await auditService.log({
      organizationId: orgId,
      actorUserId: user.id,
      action: 'auth.failed_login',
      resourceType: 'auth',
      resourceId: user.id,
      outcome: 'failure',
      reason: 'Invalid password',
      details: { attemptedEmail: email },
      ipAddress,
    }).catch(() => {});

    await notificationService.notifyByPermission({
      organizationId: orgId,
      permission: 'user.view',
      type: 'security_alert',
      title: 'Failed Login Attempt',
      message: `Failed login attempt recorded for user account '${user.email}'.`,
      severity: 'danger',
      resourceType: 'auth',
      resourceId: user.id,
    }).catch(() => {});

    throw invalid();
  }

  if (user.status !== 'active') {
    const orgId = await resolveUserOrgId(user.id);
    await auditService.log({
      organizationId: orgId,
      actorUserId: user.id,
      action: 'auth.failed_login',
      resourceType: 'auth',
      resourceId: user.id,
      outcome: 'failure',
      reason: 'Account inactive',
      details: { attemptedEmail: user.email },
      ipAddress,
    }).catch(() => {});
    throw new AppError('Account is inactive', {
      statusCode: 403,
      code: 'ACCOUNT_INACTIVE',
    });
  }

  const safeUser = await toSafeUserWithAuthorization(user);
  const token = jwt.sign(
    { sub: user.id, branchId: safeUser.branch_id },
    env.auth.jwtSecret,
    { expiresIn: env.auth.jwtExpiresIn }
  );

  const orgId = safeUser.organization_id || (await resolveUserOrgId(user.id));
  await auditService.log({
    organizationId: orgId,
    actorUserId: user.id,
    action: 'auth.login',
    resourceType: 'auth',
    resourceId: user.id,
    outcome: 'success',
    details: { email: user.email },
    ipAddress,
  }).catch(() => {});

  return { user: safeUser, token };
}

async function getUserByToken(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.auth.jwtSecret);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new AuthenticationError('Session expired', 'AUTHENTICATION_EXPIRED');
    }
    throw new AuthenticationError('Invalid authentication state', 'AUTHENTICATION_INVALID');
  }

  const user = await authRepository.findById(payload.sub);
  if (!user) {
    throw new AuthenticationError('Invalid authentication state', 'AUTHENTICATION_INVALID');
  }
  if (user.status !== 'active') {
    throw new AppError('Account is inactive', {
      statusCode: 403,
      code: 'ACCOUNT_INACTIVE',
    });
  }

  const selectedBranchId = payload.branchId !== undefined ? payload.branchId : null;
  return toSafeUserWithAuthorization(user, selectedBranchId);
}

async function setActiveContext(userId, targetBranchId) {
  const user = await authRepository.findById(userId);
  if (!user || user.status !== 'active') {
    throw new AuthenticationError('Invalid user state', 'AUTHENTICATION_INVALID');
  }

  const scope = await authorizationService.getUserScope(userId);
  const pool = getPool();

  if (targetBranchId !== null && targetBranchId !== undefined) {
    const numBranchId = Number(targetBranchId);
    if (!Number.isInteger(numBranchId) || numBranchId <= 0) {
      throw new AppError('Valid branchId is required', { statusCode: 400, code: 'VALIDATION_FAILED' });
    }

    const [bRows] = await pool.query(
      `SELECT b.id, b.name, b.organization_id, b.status, o.name AS organization_name
       FROM branches b
       JOIN organizations o ON o.id = b.organization_id
       WHERE b.id = ? LIMIT 1`,
      [numBranchId]
    );
    const branch = bRows[0];
    if (!branch || branch.status !== 'active') {
      throw new AppError('Branch not found or inactive', { statusCode: 404, code: 'BRANCH_NOT_FOUND' });
    }

    // Verify authorized access to branch
    const hasBranchAccess = scope.organizationIds.has(branch.organization_id) || scope.branchIds.has(branch.id);
    if (!hasBranchAccess) {
      throw new AppError('You do not have access to this branch context', { statusCode: 403, code: 'FORBIDDEN' });
    }

    const token = jwt.sign(
      { sub: userId, branchId: branch.id },
      env.auth.jwtSecret,
      { expiresIn: env.auth.jwtExpiresIn }
    );
    const updatedUser = await toSafeUserWithAuthorization(user, branch.id);
    return { user: updatedUser, token };
  }

  // Clear explicit branch selection back to organization scope (if org-scoped)
  if (scope.organizationIds.size === 0) {
    throw new AppError('Branch-scoped users cannot clear branch context', { statusCode: 403, code: 'FORBIDDEN' });
  }

  const token = jwt.sign(
    { sub: userId, branchId: null },
    env.auth.jwtSecret,
    { expiresIn: env.auth.jwtExpiresIn }
  );
  const updatedUser = await toSafeUserWithAuthorization(user, null);
  return { user: updatedUser, token };
}

async function updateProfile(userId, { name }) {
  if (!name || !name.trim()) {
    throw new AppError('Full name is required', { statusCode: 400, code: 'VALIDATION_FAILED' });
  }
  const pool = getPool();
  await pool.query('UPDATE users SET name = ? WHERE id = ?', [name.trim(), userId]);
  const user = await authRepository.findById(userId);
  return toSafeUserWithAuthorization(user);
}

async function updateProfilePhoto(userId, photoUrl) {
  const pool = getPool();
  await pool.query('UPDATE users SET profile_photo_url = ? WHERE id = ?', [photoUrl, userId]);
  const user = await authRepository.findById(userId);
  return toSafeUserWithAuthorization(user);
}

async function changePassword(userId, { currentPassword, newPassword }) {
  if (!currentPassword) {
    throw new AppError('Current password is required', { statusCode: 400, code: 'VALIDATION_FAILED' });
  }
  if (!newPassword || newPassword.length < 8) {
    throw new AppError('New password must be at least 8 characters long', { statusCode: 400, code: 'VALIDATION_FAILED' });
  }
  const user = await authRepository.findById(userId);
  if (!user) {
    throw new AppError('User not found', { statusCode: 404, code: 'USER_NOT_FOUND' });
  }
  const match = await bcrypt.compare(currentPassword, user.password_hash);
  if (!match) {
    throw new AppError('Current password is incorrect', { statusCode: 400, code: 'INVALID_CREDENTIALS' });
  }
  const newHash = await bcrypt.hash(newPassword, 10);
  const pool = getPool();
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, userId]);
  return { success: true, message: 'Password updated successfully' };
}

export default {
  login,
  getUserByToken,
  toSafeUser,
  toSafeUserWithAuthorization,
  setActiveContext,
  updateProfile,
  updateProfilePhoto,
  changePassword,
};
