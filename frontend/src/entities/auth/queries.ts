import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type AuthUser } from '../../shared/api/client';

const accountKey = ['auth', 'accounts'];
export const useAccounts = () =>
  useQuery({
    queryKey: accountKey,
    queryFn: () => api<{ items: AuthUser[] }>('GET', '/auth/accounts'),
    select: (data) => data.items,
  });

export function useAccountSave<T>(send: (input: T) => Promise<AuthUser>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: accountKey });
      void client.invalidateQueries({ queryKey: ['crm'] });
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: accountKey });
        void client.invalidateQueries({ queryKey: ['crm', 'settings'] });
      }
    },
  });
}
