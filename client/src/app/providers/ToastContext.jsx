import { createContext, useCallback, useContext, useRef, useState } from 'react';

export const ToastContext = createContext(null);

/**
 * Toast types: 'success' | 'error' | 'warning' | 'info'
 *
 * Usage anywhere in the tree:
 *   const toast = useToast();
 *   toast.success('Saved!');
 *   toast.error('Something went wrong.');
 *   toast.warning('Stock below reorder level.');
 *   toast.info('Profile photo updated.');
 *   toast.show({ type: 'success', message: 'Done', duration: 5000 });
 */
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    ({ type = 'info', title, message, duration = 4000 }) => {
      const id = ++idRef.current;
      setToasts((prev) => [...prev.slice(-4), { id, type, title, message }]); // cap at 5
      if (duration > 0) {
        setTimeout(() => dismiss(id), duration);
      }
      return id;
    },
    [dismiss],
  );

  const success = useCallback((message, title) => show({ type: 'success', message, title }), [show]);
  const error   = useCallback((message, title) => show({ type: 'error',   message, title, duration: 6000 }), [show]);
  const warning = useCallback((message, title) => show({ type: 'warning', message, title, duration: 5000 }), [show]);
  const info    = useCallback((message, title) => show({ type: 'info',    message, title }), [show]);

  return (
    <ToastContext.Provider value={{ show, success, error, warning, info, dismiss }}>
      {children}
      <ToastContainer toasts={toasts} dismiss={dismiss} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx;
}

/* ─── Internal ToastContainer ─────────────────────────────────────────────── */

const ICONS = {
  success: (
    <svg className="w-5 h-5 text-emerald-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  error: (
    <svg className="w-5 h-5 text-rose-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  warning: (
    <svg className="w-5 h-5 text-amber-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
    </svg>
  ),
  info: (
    <svg className="w-5 h-5 text-blue-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
};

const BARS = {
  success: 'bg-emerald-500',
  error:   'bg-rose-500',
  warning: 'bg-amber-500',
  info:    'bg-blue-500',
};

function ToastItem({ toast, dismiss }) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      className="relative flex items-start gap-3 w-full max-w-sm bg-white rounded-2xl shadow-xl border border-slate-200/80 px-4 py-3.5 overflow-hidden
                 animate-slideInRight"
    >
      {/* Left colour bar */}
      <div className={`absolute left-0 top-0 bottom-0 w-1 rounded-l-2xl ${BARS[toast.type]}`} />

      {/* Icon */}
      <div className="mt-0.5">{ICONS[toast.type]}</div>

      {/* Text */}
      <div className="flex-1 min-w-0">
        {toast.title && (
          <p className="text-sm font-bold text-slate-900 leading-snug truncate">{toast.title}</p>
        )}
        <p className="text-xs text-slate-600 leading-snug mt-0.5">{toast.message}</p>
      </div>

      {/* Dismiss button */}
      <button
        onClick={() => dismiss(toast.id)}
        aria-label="Dismiss notification"
        className="shrink-0 mt-0.5 p-0.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors focus:outline-none"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function ToastContainer({ toasts, dismiss }) {
  if (toasts.length === 0) return null;
  return (
    /* Fixed bottom-right stack, above everything (z-[9999]) */
    <div
      aria-label="Notifications"
      className="fixed bottom-6 right-6 z-[9999] flex flex-col-reverse gap-2.5 items-end pointer-events-none"
    >
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto w-full max-w-sm">
          <ToastItem toast={t} dismiss={dismiss} />
        </div>
      ))}
    </div>
  );
}
