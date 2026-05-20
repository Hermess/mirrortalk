import { create } from "zustand";

const STORAGE_KEY = "mirrortalk-session";

type SessionState = {
  isAuthenticated: boolean;
  email?: string;
  login: (email: string) => void;
  logout: () => void;
  resetSession: () => void;
};

const readSession = () => {
  if (typeof window === "undefined") {
    return { isAuthenticated: false };
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return { isAuthenticated: false };
  }

  try {
    const session = JSON.parse(raw) as { email?: string };
    return {
      isAuthenticated: Boolean(session.email),
      email: session.email,
    };
  } catch {
    return { isAuthenticated: false };
  }
};

export const useSessionStore = create<SessionState>((set) => ({
  ...readSession(),
  login: (email) => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ email }));
    set({ isAuthenticated: true, email });
  },
  logout: () => {
    window.localStorage.removeItem(STORAGE_KEY);
    set({ isAuthenticated: false, email: undefined });
  },
  resetSession: () => {
    window.localStorage.removeItem(STORAGE_KEY);
    set({ isAuthenticated: false, email: undefined });
  },
}));
