import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './axios';
import { TIME_ZONE } from '../utils/format';

export const queryKeys = {
  me: ['me'],
  repos: ['repos'],
  repo: (repoId) => ['repo', repoId],
  analyticsForRepo: (repoId) => ['analytics', repoId],
  analytics: (repoId, metric, range, extra = {}) => ['analytics', repoId, metric, range, TIME_ZONE, extra],
};

// ---------- Auth ----------

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => {
      try {
        const { data } = await api.get('/auth/me');
        return data.user;
      } catch (err) {
        if (err.status === 401) return null; // not signed in is a normal state, not an error
        throw err;
      }
    },
    staleTime: Infinity,
    retry: false,
  });
}

export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post('/auth/logout'),
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(queryKeys.me, null);
    },
  });
}

// ---------- Repositories ----------

export function useRepos() {
  return useQuery({
    queryKey: queryKeys.repos,
    queryFn: () => api.get('/repos').then((r) => r.data.repos),
    staleTime: 60_000,
  });
}

export function useRepo(repoId) {
  return useQuery({
    queryKey: queryKeys.repo(repoId),
    queryFn: () => api.get(`/repos/${repoId}`).then((r) => r.data.repo),
    enabled: Boolean(repoId),
    // If a sync is running (e.g. started in another tab), poll until it finishes.
    refetchInterval: (query) => (query.state.data?.syncStatus === 'syncing' ? 5000 : false),
  });
}

export function useSyncRepo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ owner, name }) =>
      api.post(`/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/sync`).then((r) => r.data),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKeys.repo(data.repo._id), data.repo);
      queryClient.invalidateQueries({ queryKey: queryKeys.analyticsForRepo(data.repo._id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.repos });
    },
    onError: () => {
      // A failed sync updates the repo's status server-side; refresh it.
      queryClient.invalidateQueries({ queryKey: queryKeys.repos });
      queryClient.invalidateQueries({ queryKey: ['repo'] });
    },
  });
}

// ---------- Analytics ----------

/** `extra` adds query parameters (e.g. { path } for the folder explorer). */
export function useAnalytics(metric, repoId, range, extra = {}) {
  return useQuery({
    queryKey: queryKeys.analytics(repoId, metric, range, extra),
    queryFn: () =>
      api.get(`/analytics/${metric}`, { params: { repoId, range, tz: TIME_ZONE, ...extra } }).then((r) => r.data),
    enabled: Boolean(repoId),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData, // keep the old chart visible while a new range loads
  });
}

/** Year-in-code recap; scope is 'repo' or 'me'. */
export function useWrapped(repoId, scope) {
  return useQuery({
    queryKey: ['analytics', repoId, 'wrapped', scope, TIME_ZONE],
    queryFn: () => api.get('/analytics/wrapped', { params: { repoId, scope, tz: TIME_ZONE } }).then((r) => r.data),
    enabled: Boolean(repoId),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
}

/** Generates (or regenerates) the architecture diagram, then caches the result. */
export function useGenerateArchitecture(repoId) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/repos/${repoId}/architecture`).then((r) => r.data),
    onSuccess: (data) => queryClient.setQueryData(queryKeys.analytics(repoId, 'architecture', 30), data),
  });
}
