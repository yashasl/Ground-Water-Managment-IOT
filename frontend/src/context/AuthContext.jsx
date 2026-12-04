import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import authService from '../services/authService';
import { demoAccounts } from '../data/mockData';

const STORAGE_KEY = 'gw_session';
const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === 'true';

export const AuthContext = createContext(null);

const readStoredSession = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
};

const withoutPassword = (account) => {
  const { password, ...user } = account;

  return user;
};

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(readStoredSession);
  const [loading, setLoading] = useState(Boolean(session?.token && !session?.isDemo));

  const persistSession = useCallback((nextSession) => {
    setSession(nextSession);

    if (nextSession) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextSession));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  useEffect(() => {
    const storedSession = readStoredSession();

    if (!storedSession?.token || storedSession.isDemo) {
      setLoading(false);
      return undefined;
    }

    let active = true;

    authService
      .getMe()
      .then((result) => {
        if (!active) {
          return;
        }

        persistSession({
          ...storedSession,
          user: result.user,
          isDemo: false,
        });
      })
      .catch((error) => {
        if (!active) {
          return;
        }

        if (error.response?.status === 401) {
          persistSession(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [persistSession]);

  useEffect(() => {
    const handleUnauthorized = () => {
      persistSession(null);
    };

    window.addEventListener('gw:unauthorized', handleUnauthorized);

    return () => {
      window.removeEventListener('gw:unauthorized', handleUnauthorized);
    };
  }, [persistSession]);

  const login = useCallback(
    async (credentials) => {
      try {
        const result = await authService.login(credentials);
        const nextSession = { ...result, isDemo: false };

        persistSession(nextSession);

        return nextSession;
      } catch (error) {
        if (!error.response && DEMO_MODE) {
          const normalizedEmail = credentials.email.trim().toLowerCase();
          const demoAccount = Object.values(demoAccounts).find(
            (account) => account.email.toLowerCase() === normalizedEmail && account.password === credentials.password,
          );

          if (demoAccount) {
            const nextSession = {
              user: withoutPassword(demoAccount),
              token: 'demo-session',
              isDemo: true,
            };

            persistSession(nextSession);

            return nextSession;
          }
        }

        if (!error.response) {
          throw new Error('Backend is unavailable. Check that the API is running and VITE_API_BASE_URL is correct.');
        }

        throw error;
      }
    },
    [persistSession],
  );

  const loginDemo = useCallback(
    (role) => {
      if (!DEMO_MODE) {
        throw new Error('Demo mode is disabled.');
      }

      const account = demoAccounts[role];

      if (!account) {
        throw new Error('Demo account not found.');
      }

      const nextSession = {
        user: withoutPassword(account),
        token: 'demo-session',
        isDemo: true,
      };

      persistSession(nextSession);

      return nextSession;
    },
    [persistSession],
  );

  const register = useCallback(
    async (payload) => {
      try {
        const result = await authService.register(payload);
        const nextSession = { ...result, isDemo: false };

        persistSession(nextSession);

        return nextSession;
      } catch (error) {
        if (!error.response && DEMO_MODE) {
          const demoUser = {
            ...payload,
            id: `demo-${Date.now()}`,
            role: 'user',
            accountStatus: 'active',
            householdId: 'HH-1042',
            householdName: 'Demo household',
            joinedOn: new Date().toISOString(),
          };

          delete demoUser.password;
          delete demoUser.confirmPassword;

          const nextSession = {
            user: demoUser,
            token: 'demo-session',
            isDemo: true,
          };

          persistSession(nextSession);

          return nextSession;
        }

        if (!error.response) {
          throw new Error('Backend is unavailable. Check that the API is running and VITE_API_BASE_URL is correct.');
        }

        throw error;
      }
    },
    [persistSession],
  );

  const updateProfile = useCallback(
    async (payload) => {
      if (session?.isDemo) {
        const nextSession = {
          ...session,
          user: { ...session.user, ...payload },
        };

        persistSession(nextSession);

        return nextSession.user;
      }

      const result = await authService.updateProfile(payload);
      const nextSession = {
        ...session,
        user: result.user,
      };

      persistSession(nextSession);

      return result.user;
    },
    [persistSession, session],
  );

  const logout = useCallback(() => {
    persistSession(null);
  }, [persistSession]);

  const value = useMemo(
    () => ({
      user: session?.user || null,
      token: session?.token || null,
      isDemo: Boolean(session?.isDemo),
      isAuthenticated: Boolean(session?.token),
      isAdmin: session?.user?.role === 'admin',
      loading,
      login,
      loginDemo,
      register,
      logout,
      updateProfile,
    }),
    [loading, login, loginDemo, logout, register, session, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
