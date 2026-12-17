/**
 * A change (POST, PUT, DELETE) with the queries it makes stale. `invalidates` lists the keys (from `keys.ts`) to ask
 * again once the call worked; the mutation resolves after they were asked, so a screen that waits for it shows fresh data.
 */
import {
  type UseMutationOptions,
  type UseMutationResult,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import type { ApiError } from '../client';
import type { QueryKey } from './keys';

export interface ApiMutationOptions<TData, TVariables> extends Omit<
  UseMutationOptions<TData, ApiError, TVariables>,
  'onSuccess'
> {
  /** Keys to invalidate after success; may depend on the answer and the variables. */
  invalidates?: QueryKey[] | ((data: TData, variables: TVariables) => QueryKey[]);
  onSuccess?: (data: TData, variables: TVariables) => void | Promise<void>;
}

export function useApiMutation<TData, TVariables = void>(
  options: ApiMutationOptions<TData, TVariables>,
): UseMutationResult<TData, ApiError, TVariables> {
  const client = useQueryClient();
  const { invalidates, onSuccess, ...rest } = options;
  return useMutation<TData, ApiError, TVariables>({
    ...rest,
    onSuccess: async (data, variables) => {
      const keys =
        typeof invalidates === 'function' ? invalidates(data, variables) : (invalidates ?? []);
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
      await onSuccess?.(data, variables);
    },
  });
}
