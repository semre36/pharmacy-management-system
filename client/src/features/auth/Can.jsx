import { useContext } from 'react';

import { AuthContext } from './AuthContext.jsx';

/**
 * Returns a predicate: (permission: string) => boolean.
 *
 * Mirrors AuthContext.can() exactly — SYSTEM_ADMINISTRATOR bypasses all
 * permission checks so admins never get hidden action buttons in-page.
 */
export function useCan() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useCan must be used inside <AuthProvider>');
  return (permission) => {
    if (!ctx.user) return false;
    const isAdmin = ctx.user.roles?.some((r) => r.code === 'SYSTEM_ADMINISTRATOR');
    if (isAdmin) return true;
    return Array.isArray(ctx.user.permissions) && ctx.user.permissions.includes(permission);
  };
}

/**
 * Renders children only when the current user holds the given permission.
 * SYSTEM_ADMINISTRATOR always passes (admin bypass — consistent with AuthContext.can()).
 *
 * @param {string}      permission  - e.g. 'product.create'
 * @param {ReactNode}   fallback    - rendered when access is denied (default: null)
 */
export function Can({ permission, children, fallback = null }) {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('Can must be used inside <AuthProvider>');
  if (!ctx.user) return fallback;
  const isAdmin = ctx.user.roles?.some((r) => r.code === 'SYSTEM_ADMINISTRATOR');
  const allowed = isAdmin || (Array.isArray(ctx.user.permissions) && ctx.user.permissions.includes(permission));
  return allowed ? children : fallback;
}
