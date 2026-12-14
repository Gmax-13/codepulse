import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../ui/Button';
import { Logo } from './Logo';

export function AppShell() {
  const { user, logout, isLoggingOut } = useAuth();

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/repos" className="rounded-md" aria-label="CodePulse home">
            <Logo />
          </Link>
          <div className="flex items-center gap-3">
            {user?.avatar && <img src={user.avatar} alt="" className="h-8 w-8 rounded-full border border-slate-200" />}
            <span className="hidden text-sm font-medium text-slate-700 sm:inline">{user?.username}</span>
            <Button variant="ghost" size="sm" onClick={logout} loading={isLoggingOut}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <Outlet />
      </main>
    </div>
  );
}
