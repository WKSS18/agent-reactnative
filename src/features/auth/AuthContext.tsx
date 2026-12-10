import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { api, ApiError } from "@/data/api";
import type { User } from "@/domain/models";
import { tokenStore } from "./tokenStore";
type State = {
  token: string | null;
  user: User | null;
  booting: boolean;
  authenticate: (email: string, password: string, register: boolean) => Promise<void>;
  logout: () => Promise<void>;
};
const C = createContext<State | null>(null);
export function AuthProvider({ children }: PropsWithChildren) {
  const [token, setToken] = useState<string | null>(null),
    [user, setUser] = useState<User | null>(null),
    [booting, setBooting] = useState(true);
  useEffect(() => {
    void (async () => {
      try {
        const saved = await tokenStore.get();
        if (saved) {
          setUser(await api.me(saved));
          setToken(saved);
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) await tokenStore.clear();
      } finally {
        setBooting(false);
      }
    })();
  }, []);
  const value = useMemo<State>(
    () => ({
      token,
      user,
      booting,
      authenticate: async (email, password, register) => {
        if (register) await api.register(email, password);
        const result = await api.login(email, password);
        const current = await api.me(result.access_token);
        await tokenStore.set(result.access_token);
        setToken(result.access_token);
        setUser(current);
      },
      logout: async () => {
        await tokenStore.clear();
        setToken(null);
        setUser(null);
      },
    }),
    [token, user, booting],
  );
  return <C.Provider value={value}>{children}</C.Provider>;
}
export const useAuth = () => {
  const v = useContext(C);
  if (!v) throw new Error("AuthProvider missing");
  return v;
};
