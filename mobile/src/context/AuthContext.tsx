import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { ApiError, api, setAuthExpiredHandler, tokenStore } from '@/lib/api';
import { queryPersister } from '@/lib/queryClient';
import type { User } from '@/types';

// Not sensitive (no tokens), and it lets an engineer who is already signed in
// open the app in a plant room with no signal.
const USER_KEY = 'bb.user';

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    if (next) AsyncStorage.setItem(USER_KEY, JSON.stringify(next)).catch(() => {});
    else AsyncStorage.removeItem(USER_KEY).catch(() => {});
  }, []);

  const clearSession = useCallback(async () => {
    await tokenStore.clear();
    setUser(null);
    // Cached screens belong to the previous account.
    queryClient.clear();
    await queryPersister.removeClient();
  }, [queryClient, setUser]);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      clearSession();
    });
    return () => setAuthExpiredHandler(null);
  }, [clearSession]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { refresh } = await tokenStore.load();
      if (!refresh) {
        if (!cancelled) setLoading(false);
        return;
      }
      const cached = await AsyncStorage.getItem(USER_KEY);
      if (cached && !cancelled) setUserState(JSON.parse(cached) as User);
      if (!cancelled) setLoading(false);

      try {
        const fresh = await api.me();
        if (!cancelled) setUser(fresh);
      } catch (error) {
        // Offline or a server hiccup: keep the cached user. A dead refresh token
        // has already cleared the session via the expired handler; a disabled
        // account (403) is cleared here.
        if (error instanceof ApiError && error.status === 403 && !cancelled) {
          await clearSession();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clearSession, setUser]);

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await api.login(email.trim(), password);
      await tokenStore.set(tokens.access_token, tokens.refresh_token);
      setUser(tokens.user);
      return tokens.user;
    },
    [setUser],
  );

  const logout = useCallback(async () => {
    const refresh = tokenStore.refresh;
    if (refresh) api.logout(refresh).catch(() => {});
    await clearSession();
  }, [clearSession]);

  const value = useMemo(
    () => ({ user, loading, login, logout, setUser: (u: User) => setUser(u) }),
    [user, loading, login, logout, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
