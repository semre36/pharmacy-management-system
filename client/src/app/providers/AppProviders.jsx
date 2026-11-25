import { RouterProvider } from 'react-router-dom';

import router from '../../routes/router.jsx';
import { AuthProvider } from '../../features/auth/AuthContext.jsx';
import { ToastProvider } from './ToastContext.jsx';

/**
 * Application providers (outermost → innermost):
 *   ToastProvider  — global toast stack, available everywhere
 *     AuthProvider — auth state, login/logout, permissions
 *       RouterProvider — all page routes
 */
function AppProviders() {
  return (
    <ToastProvider>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </ToastProvider>
  );
}

export default AppProviders;
