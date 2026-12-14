import { Navigate, useSearchParams } from 'react-router-dom';
import { API_BASE } from '../api/axios';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/layout/Logo';
import { Alert } from '../components/ui/States';
import { FullPageSpinner } from '../components/ui/Spinner';

const ERROR_MESSAGES = {
  access_denied: 'GitHub sign-in was cancelled.',
  invalid_state: 'Your sign-in session expired or was invalid. Please try again.',
  invalid_request: 'GitHub returned an incomplete response. Please try again.',
  github_error: 'GitHub sign-in failed. Please try again.',
};

const HIGHLIGHTS = ['Commit activity & heatmap', 'PR cycle time & review turnaround', 'Issue flow & contributor activity'];

export default function Login() {
  const { user, isLoading } = useAuth();
  const [params] = useSearchParams();
  const error = params.get('error');

  if (isLoading) return <FullPageSpinner />;
  if (user) return <Navigate to="/repos" replace />;

  return (
    <div className="flex min-h-screen items-center justify-center bg-linear-to-b from-indigo-50 to-slate-50 px-4">
      <main className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <Logo className="text-lg" />
        <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">Engineering activity, at a glance</h1>
        <p className="mt-2 text-slate-600">Connect GitHub, pick a repository, and see how work flows — visualized.</p>

        <ul className="mt-6 space-y-2 text-sm text-slate-700">
          {HIGHLIGHTS.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <svg className="h-4 w-4 text-indigo-600" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.6l7.3-7.3a1 1 0 0 1 1.4 0Z" clipRule="evenodd" />
              </svg>
              {item}
            </li>
          ))}
        </ul>

        {error && (
          <div className="mt-6">
            <Alert>{ERROR_MESSAGES[error] ?? 'Sign-in failed. Please try again.'}</Alert>
          </div>
        )}

        {/* A full-page navigation (not XHR): the server redirects to GitHub's consent screen. */}
        <a
          href={`${API_BASE}/auth/github`}
          className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 text-sm font-medium text-white shadow-sm transition-colors hover:bg-slate-800"
        >
          <svg className="h-5 w-5" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
          </svg>
          Sign in with GitHub
        </a>
        <p className="mt-3 text-center text-xs text-slate-600">
          Read access to your repositories is used only to compute analytics.
        </p>
      </main>
    </div>
  );
}
