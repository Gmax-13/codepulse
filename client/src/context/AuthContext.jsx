import { createContext, useContext, useMemo } from 'react';
import { useLogout, useMe } from '../api/queries';

const AuthContext = createContext(null);

/** Exposes the signed-in user (from GET /api/auth/me) and a logout action to the whole app. */
export function AuthProvider({ children }) {
  const me = useMe();
  const logoutMutation = useLogout();

  const value = useMemo(
    () => ({
      user: me.data ?? null,
      isLoading: me.isPending,
      error: me.error,
      retry: me.refetch,
      logout: () => logoutMutation.mutate(),
      isLoggingOut: logoutMutation.isPending,
    }),
    [me.data, me.isPending, me.error, me.refetch, logoutMutation]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
