import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Card, Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { useCopy } from '../../../i18n/useCopy';
import { toHref } from '../../../platform';
import { space } from '../../../theme/tokens';
import { ChipButton } from '../../firm/components/FirmParts';
import type { ChecklistUpload } from '../../portal/components/RequestChecklist';
import { useReturnDocuments } from '../hooks/useReturnDocuments';
import { CHAT_PATH, type ReturnRequest } from '../model/returnDocuments';
import { ReturnLineRow } from './ReturnLineRow';

type Docs = ReturnType<typeof useReturnDocuments>;

/** One request of the return: its progress and a row for each line, with her moves wired to the list. */
function RequestCard({
  request,
  docs,
  upload,
}: Readonly<{ request: ReturnRequest; docs: Docs; upload: ChecklistUpload }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const router = useRouter();
  const version = request.version ?? 0;
  return (
    <Card>
      <View style={{ gap: space.md }} testID={`rd-request-${request.id}`}>
        {request.title ? <Text variant="answer">{request.title}</Text> : null}
        <Text color={colors.textSecondary} testID={`rd-progress-${request.id}`}>
          {copyOf('portal.rd.progress', {
            received: String(request.progress.received),
            required: String(request.progress.required),
          })}
        </Text>
        {request.lines.map((line) => (
          <ReturnLineRow
            key={line.id}
            request={request}
            line={line}
            upload={upload}
            moves={{
              busy: docs.busy === line.id,
              error: docs.errors[line.id] || undefined,
              onDontHave: (note) => {
                void docs.run(line.id, () => docs.api.dontHave(request.id, line.id, version, note));
              },
              onLater: (until) => {
                void docs.run(line.id, () => docs.api.later(request.id, line.id, version, until));
              },
              onReopen: () => {
                void docs.run(line.id, () => docs.api.reopen(request.id, line.id, version));
              },
              onAsk: (body) => {
                void docs
                  .run(line.id, () => docs.api.ask(request.id, line.id, body))
                  .then((ok) => {
                    if (ok) router.push(toHref(CHAT_PATH));
                  });
              },
            }}
          />
        ))}
      </View>
    </Card>
  );
}

/**
 * The document list of her return (AF58): each line with its state and her moves. Not shown when the list is empty
 * or the BFF answers 404 (the firm's flag is off); other failures show an alert with "Try again". `tick` changes
 * after an upload so the list is read again.
 */
export function ReturnDocuments({
  upload,
  tick,
}: Readonly<{ upload: ChecklistUpload; tick: number }>) {
  const colors = useColors();
  const copyOf = useCopy();
  const docs = useReturnDocuments(tick);
  const { state, items } = docs;
  if (state.status === 'error' && state.code !== 'not_found') {
    return (
      <View style={{ gap: space.sm }}>
        <Text testID="rd-error" color={colors.error} accessibilityRole="alert">
          {copyOf('portal.rd.loadFailed')}
        </Text>
        <ChipButton testID="rd-retry" label={copyOf('portal.rd.retry')} onPress={docs.reload} />
      </View>
    );
  }
  if (!items || items.length === 0) return null;
  return (
    <View style={{ gap: space.md, paddingBottom: space.md }} testID="rd-list">
      <Text variant="label" accessibilityRole="header" aria-level={2}>
        {copyOf('portal.rd.title')}
      </Text>
      {items.map((request) => (
        <RequestCard key={request.id} request={request} docs={docs} upload={upload} />
      ))}
    </View>
  );
}
