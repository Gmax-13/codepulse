import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useRepo, useWrapped } from '../api/queries';
import { useAuth } from '../context/AuthContext';
import { StoryPlayer } from '../components/wrapped/StoryPlayer';
import { buildSlides } from '../components/wrapped/slides';
import { FullPageSpinner } from '../components/ui/Spinner';
import { EmptyState } from '../components/ui/States';

/** "Wrapped": a year-in-code recap for one repository, shown as story slides. */
export default function Wrapped() {
  const { repoId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [scope, setScope] = useState('repo');

  const repoQuery = useRepo(repoId);
  const wrappedQuery = useWrapped(repoId, scope);
  const close = () => navigate(`/repos/${repoId}`);

  const slides = useMemo(
    () =>
      wrappedQuery.data && repoQuery.data
        ? buildSlides(wrappedQuery.data, {
            repoName: repoQuery.data.fullName,
            scope,
            setScope,
            login: user?.username,
            onClose: close,
            isFetching: wrappedQuery.isPlaceholderData,
          })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wrappedQuery.data, wrappedQuery.isPlaceholderData, repoQuery.data, scope, user?.username]
  );

  if (repoQuery.isError || wrappedQuery.isError) {
    const error = repoQuery.error ?? wrappedQuery.error;
    return (
      <EmptyState
        className="min-h-screen"
        title="Could not load your Wrapped"
        message={error.message}
        action={
          <Link to={`/repos/${repoId}`} className="mt-2 text-sm font-medium text-indigo-700 hover:underline">
            Back to dashboard
          </Link>
        }
      />
    );
  }

  if (!slides) return <FullPageSpinner label="Wrapping up your year…" />;

  // Remount per scope so switching starts again from the intro.
  return <StoryPlayer key={scope} slides={slides} onClose={close} />;
}
