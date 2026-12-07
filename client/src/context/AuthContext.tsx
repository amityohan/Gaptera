import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError } from '../services/api';
import * as authService from '../services/auth.service';
import type {
  GoogleAuthPayload,
  GoogleLinkPayload,
  LoginPayload,
  RegisterPayload,
  User,
} from '../types/api';

export interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  sessionError: string | null;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  loginWithGoogle: (payload: GoogleAuthPayload) => Promise<User>;
  linkGoogle: (payload: GoogleLinkPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<User | null>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
  initialUser?: User | null;
  skipInitialHydration?: boolean;
}

export function AuthProvider({
  children,
  initialUser = null,
  skipInitialHydration = false,
}: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(initialUser);
  const [isLoading, setIsLoading] = useState<boolean>(!skipInitialHydration);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const hydratedRef = useRef(false);

  const refreshSession = useCallback(async (): Promise<User | null> => {
    setIsLoading(true);
    try {
      const response = await authService.fetchCurrentUser();
      setUser(response.user);
      setSessionError(null);
      return response.user;
    } catch (error) {
      setUser(null);
      if (error instanceof ApiError && error.status === 401) {
        setSessionError(null);
      } else {
        const message =
          error instanceof Error ? error.message : 'Unable to verify session';
        setSessionError(message);
      }
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (skipInitialHydration || hydratedRef.current) {
      return;
    }
    hydratedRef.current = true;
    void refreshSession();
  }, [refreshSession, skipInitialHydration]);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const response = await authService.login(payload);
    setUser(response.user);
    setSessionError(null);
    return response.user;
  }, []);

  const register = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const response = await authService.register(payload);
      setUser(response.user);
      setSessionError(null);
      return response.user;
    },
    [],
  );

  const loginWithGoogle = useCallback(
    async (payload: GoogleAuthPayload): Promise<User> => {
      const response = await authService.authenticateWithGoogle(payload);
      setUser(response.user);
      setSessionError(null);
      return response.user;
    },
    [],
  );

  const linkGoogle = useCallback(
    async (payload: GoogleLinkPayload): Promise<User> => {
      const response = await authService.linkGoogleAccount(payload);
      setUser(response.user);
      setSessionError(null);
      return response.user;
    },
    [],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout();
    } catch {
      // Clear local session state even if server logout fails.
    } finally {
      setUser(null);
      setSessionError(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      sessionError,
      login,
      register,
      loginWithGoogle,
      linkGoogle,
      logout,
      refreshSession,
    }),
    [
      user,
      isLoading,
      sessionError,
      login,
      register,
      loginWithGoogle,
      linkGoogle,
      logout,
      refreshSession,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
