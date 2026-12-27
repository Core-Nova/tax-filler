import type { RecordEnvelope } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Field, SecondaryButton, Text } from '../../../components/ui';
import { toApiError } from '../../../api/query/apiError';
import { queryKeys } from '../../../api/query/keys';
import { useApiMutation } from '../../../api/query/useApiMutation';
import { formatDate } from '../../../i18n/dates';
import type { Language } from '../../../i18n/messages';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { clientRequestsQuery } from '../api/jobRequestsQueries';
import { jobTemplateQuery, serviceCatalogueCalls } from '../api/serviceCatalogueQueries';
import { useFirm } from '../hooks/FirmProvider';
import { can } from '../model/more';
import { validDay } from '../model/reports';
import { documentsOf, listErrorKey, sentListOf } from '../model/startWork';
import { Section } from './FileParts';
import { DocumentLines } from './StartWorkScreen';

interface TemplatedJob {
  id: string;
  clientId: string;
  templateId: string;
}

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The template's list, whether it went out already, and the sending of it. */
function useDocumentList(job: TemplatedJob) {
  const { api } = useAuth();
  const { lang } = useI18n();
  const template = useQuery(jobTemplateQuery(api, job.templateId));
  const requests = useQuery(clientRequestsQuery(api, job.clientId, lang));
  const send = useApiMutation({
    mutationFn: (due: string) => serviceCatalogueCalls(api, lang).sendDocumentList(job.id, due),
    invalidates: [queryKeys.jobRequests.ofClient(job.clientId)],
  });
  const error = send.isError ? toApiError(send.error) : null;
  return {
    documents: documentsOf(template.data),
    ready: requests.isSuccess,
    sent: sentListOf(requests.data?.items ?? [], job.id, job.templateId),
    /** The service said it was sent although the list read before did not show it. */
    already: error?.code === 'already_requested',
    error: error ? listErrorKey(error.status, error.code) : null,
    sending: send.isPending,
    done: send.isSuccess,
    send: send.mutate,
  };
}

/** When the list went out, or that it did when the day is not known yet. */
function sentLine(
  justNow: boolean,
  sentOn: string | null | undefined,
  lang: Language,
  copyOf: ReturnType<typeof useCopy>,
): string {
  if (sentOn) return copyOf('firm.doclist.alreadyOn', { date: formatDate(sentOn, lang) });
  return copyOf(justNow ? 'firm.doclist.sent' : 'firm.doclist.already');
}

function DocumentList({ job, write }: Readonly<{ job: TemplatedJob; write: boolean }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const list = useDocumentList(job);
  const [due, setDue] = useState('');
  const [shown, setShown] = useState(false);
  if (list.documents.length === 0) return null;
  const sentOn = list.sent?.sentOn;
  const sent = list.sent !== null || list.already || list.done;
  const invalid = shown && !validDay(due);
  return (
    <Section id="doclist" title={copyOf('firm.doclist.title')} note={copyOf('firm.doclist.note')}>
      <DocumentLines documents={list.documents} />
      {sent ? (
        <Text testID="doclist-sent" {...(list.done && { accessibilityRole: 'alert' as const })}>
          {sentLine(list.done, sentOn, lang, copyOf)}
        </Text>
      ) : null}
      {write && !sent ? (
        <>
          <Field
            testID="doclist-due"
            label={copyOf('firm.doclist.due')}
            hint={copyOf('firm.start.dateHint')}
            value={due}
            autoCapitalize="none"
            onChangeText={(text) => {
              setDue(text.trim());
            }}
            {...(invalid && { error: copyOf('firm.doclist.error.date') })}
          />
          <Text color={colors.warning} testID="doclist-warning">
            {copyOf('firm.doclist.warning')}
          </Text>
        </>
      ) : null}
      {write ? (
        <SecondaryButton
          testID="doclist-send"
          label={copyOf('firm.doclist.send')}
          disabled={sent || !list.ready || list.sending}
          onPress={() => {
            setShown(true);
            if (validDay(due)) list.send(due);
          }}
        />
      ) : null}
      {list.error && !list.already ? (
        <Text color={colors.error} accessibilityRole="alert" testID="doclist-error">
          {copyOf(list.error)}
        </Text>
      ) : null}
    </Section>
  );
}

/**
 * Under a job (TX16): the documents its template asks from the client, sent in one step and once. After that the button
 * stays, disabled, with the reason above it; the request itself is in the card below. Nothing for a job without a
 * template, for a template without a list and while the flag is off.
 */
export function JobDocumentListCard({ job }: Readonly<{ job: RecordEnvelope }>) {
  const { me } = useFirm();
  const on = useFlag('firm.service_catalogue');
  const templateId = textOf(job.data.templateId);
  const clientId = textOf(job.data.clientId);
  if (!on || !templateId || !clientId) return null;
  return <DocumentList job={{ id: job.id, clientId, templateId }} write={can(me, 'job.write')} />;
}
