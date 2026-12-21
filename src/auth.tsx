import { createContext, useContext } from "react";

export type AuthUser = { id: number; email: string; name: string; createdAt: string; isAdmin?: boolean };
export type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
};

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  refresh: async () => {},
  logout: async () => {}
});

export const useAuth = () => useContext(AuthContext);
