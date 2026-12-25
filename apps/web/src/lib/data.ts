import type { RequestOf, ResponseOf, RouteName } from '@life/contract';
import {
  keepPreviousData, QueryClient, useMutation, type UseMutationOptions, useQuery, useQueryClient, type UseQueryResult,
} from '@tanstack/react-query';
import { api, ApiFailure } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Offline, fail at once with a message instead of waiting silently.
      networkMode: 'always',
      retry: (count, error) => count < 2 && error instanceof ApiFailure && (error.code === 'OFFLINE' || error.code === 'INTERNAL'),
    },
    mutations: { networkMode: 'always' },
  },
});

type Input<K extends RouteName> = RequestOf<K>;
type Args<K extends RouteName> = unknown extends Input<K> ? [input?: undefined] : [input: Input<K>];

/** Reads a GET route. While `input` changes, the previous answer stays on screen (`isPlaceholderData`). */
export function useApi<K extends RouteName>(
  name: K,
  ...[input, options]: [...args: Args<K>, options?: { enabled?: boolean }]
): UseQueryResult<ResponseOf<K>, ApiFailure> {
  return useQuery<ResponseOf<K>, ApiFailure>({
    queryKey: [name, input ?? null],
    queryFn: () => (api as (n: K, i: unknown) => Promise<ResponseOf<K>>)(name, input),
    placeholderData: keepPreviousData as never,
    enabled: (options as { enabled?: boolean } | undefined)?.enabled ?? true,
  });
}

/**
 * Changes something. Afterwards every loaded screen is refreshed: a finished task changes today, the week,
 * the year and its project, and for one person reloading them all is cheaper than tracking which.
 */
export function useAction<K extends RouteName>(
  name: K,
  options: Omit<UseMutationOptions<ResponseOf<K>, ApiFailure, Input<K>>, 'mutationFn'> = {},
) {
  const client = useQueryClient();
  return useMutation<ResponseOf<K>, ApiFailure, Input<K>>({
    ...options,
    mutationFn: (input) => (api as (n: K, i: unknown) => Promise<ResponseOf<K>>)(name, input),
    onSettled: async (...args) => {
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'authStatus' });
      await options.onSettled?.(...args);
    },
  });
}
