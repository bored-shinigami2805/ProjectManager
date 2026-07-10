import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import styles from "./Toast.module.css";

interface Toast {
  id: number;
  message: string;
  tone: "error" | "info";
  onRetry?: () => void;
}

interface ToastApi {
  /** Surface a failure with what broke and, optionally, a retry action. */
  error: (message: string, onRetry?: () => void) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const push = useCallback(
    (message: string, tone: Toast["tone"], onRetry?: () => void) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, message, tone, onRetry }]);
      // Errors with a retry linger; plain ones dismiss themselves.
      if (!onRetry) {
        window.setTimeout(() => dismiss(id), tone === "error" ? 6000 : 3500);
      }
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      error: (message, onRetry) => push(message, "error", onRetry),
      info: (message) => push(message, "info"),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className={styles.stack} role="region" aria-label="Notifications" aria-live="assertive">
        {toasts.map((toast) => (
          <div key={toast.id} className={styles.toast} data-tone={toast.tone} role="alert">
            <span className={styles.message}>{toast.message}</span>
            {toast.onRetry && (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  dismiss(toast.id);
                  toast.onRetry?.();
                }}
              >
                Retry
              </button>
            )}
            <button
              type="button"
              className={styles.close}
              aria-label="Dismiss"
              onClick={() => dismiss(toast.id)}
            >
              &times;
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside ToastProvider");
  return api;
}
