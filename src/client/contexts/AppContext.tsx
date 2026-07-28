import { createContext, ReactNode, useCallback, useContext, useState } from "react";

export interface AppToast {
  id: string;
  message: string;
  tone: "info" | "success" | "error";
}

interface AppContextValue {
  busy: string;
  setBusy: (busy: string) => void;
  error: string;
  setError: (error: string) => void;
  notice: string;
  setNotice: (notice: string) => void;
  setMessage: (message: string) => void;
  toasts: AppToast[];
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [toasts, setToasts] = useState<AppToast[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const clearToasts = useCallback(() => {
    setToasts([]);
  }, []);

  const pushToast = useCallback((message: string, tone: AppToast["tone"], timeoutMs = 4200) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((current) => [...current, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, timeoutMs);
  }, []);

  const setErrorMessage = useCallback((message: string) => {
    setError(message);
    if (message) {
      pushToast(message, "error", 7000);
    }
  }, [pushToast]);

  const setMessage = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2800);
    if (message) {
      pushToast(message, "success");
    }
  }, [pushToast]);

  return (
    <AppContext.Provider value={{ busy, setBusy, error, setError: setErrorMessage, notice, setNotice, setMessage, toasts, dismissToast, clearToasts }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within an AppProvider");
  return context;
}
