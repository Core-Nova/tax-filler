import type { RecordEnvelope } from '@taxfiller/api-types';
import { queryOptions, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { Api } from '../../../api/client';
import { errorCodeOf } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { STALE_MS } from '../../../api/query/queryClient';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { useAuth } from '../../../providers';
import type { FirmMailInput, FirmMailSettings } from '../model/firmMail';

const PATH = '/api/firm/v1/mail-settings';
const READ = { retries: 0 } as const;

/** `GET /api/firm/v1/mail-settings`: a 404 means `firm.mail` is off for the firm (the card is hidden). */
export const firmMailQuery = (api: Pick<Api, 'request'>) =>
  queryOptions({
    queryKey: queryKeys.firmMail.settings(),
    queryFn: () => api.request<FirmMailSettings>('GET', PATH, undefined, READ),
    staleTime: STALE_MS.list,
    retry: false,
  });

/** One mailbox the firm's mail may land in: its id and address. */
export interface MailboxChoice {
  id: string;
  address: string;
}

export const firmMailboxesQuery = (api: Pick<Api, 'request'>) =>
  queryOptions({
    queryKey: queryKeys.firmMail.mailboxes(),
    queryFn: async (): Promise<MailboxChoice[]> => {
      const page = await api.request<{ items: RecordEnvelope[] }>(
        'GET',
        '/api/firm/v1/mailboxes?limit=50',
        undefined,
        READ,
      );
      return page.items.flatMap((item) => {
        const address = (item.data as { address?: unknown }).address;
        return typeof address === 'string' ? [{ id: item.id, address }] : [];
      });
    },
    staleTime: STALE_MS.list,
  });

/**
 * AF14: the firm's e-mail address on our domain and its own domain with the DNS records to add. Every member reads it;
 * the service lets only those who manage the firm save or check (the app shows the form to them only). A refused read
 * (flag off) hides the card.
 */
export function useFirmMail(manage: boolean) {
  const { api } = useAuth();
  const [problem, setProblem] = useState<string | null>(null);
  const read = useQuery(firmMailQuery(api));
  const mailboxes = useQuery({
    ...firmMailboxesQuery(api),
    enabled: manage && read.data !== undefined,
  });
  const save = useApiMutation<FirmMailSettings, FirmMailInput>({
    mutationFn: (input) => api.request<FirmMailSettings>('PUT', PATH, input),
    invalidates: [queryKeys.firmMail.settings()],
    onError: (error) => setProblem(errorCodeOf(error) ?? 'failed'),
  });
  const verify = useApiMutation<FirmMailSettings, void>({
    mutationFn: () => api.request<FirmMailSettings>('POST', `${PATH}/verify`),
    invalidates: [queryKeys.firmMail.settings()],
    onError: (error) => setProblem(errorCodeOf(error) ?? 'failed'),
  });
  return {
    /** Undefined while loading, null when the firm mail is off (or the read failed). */
    settings: read.isError ? null : read.data,
    mailboxes: mailboxes.data ?? [],
    busy: save.isPending || verify.isPending,
    problem,
    save: (input: FirmMailInput) => {
      setProblem(null);
      save.mutate(input);
    },
    verify: () => {
      setProblem(null);
      verify.mutate();
    },
  };
}
