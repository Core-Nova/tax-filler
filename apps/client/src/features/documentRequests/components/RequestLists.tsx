import type { DocumentRequest } from '@taxfiller/api-types';
import { View } from 'react-native';
import { Card, LinkButton, Text } from '../../../components/ui';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type OpenItem, STATUS_KEYS } from '../model/documentRequests';

/** The title of a kind in the reader's language; the kind itself when the case does not list it. */
export type TitleOf = (docType: string) => string;

/** "Requested by your accountant" (N12, the client): each waiting document with Upload and "I don't have this". */
export function ClientRequestList({
  items,
  titleOf,
  onUpload,
  onDontHave,
}: {
  items: OpenItem[];
  titleOf: TitleOf;
  onUpload: (docType: string, title: string) => void;
  onDontHave: (open: OpenItem) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  if (items.length === 0) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="requests-client">
        <Text variant="title" accessibilityRole="header">
          {t('requests.client.title')}
        </Text>
        {items.map((open) => {
          const title = titleOf(open.item.docType);
          return (
            <View
              key={open.item.id}
              style={{ gap: space.xs }}
              testID={`requests-item-${open.item.id}`}
            >
              <Text variant="answer">{title}</Text>
              {open.item.note ? (
                <Text variant="caption" color={colors.textSecondary}>
                  {open.item.note}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.md, flexWrap: 'wrap' }}>
                <LinkButton
                  testID={`requests-upload-${open.item.id}`}
                  label={t('requests.client.upload')}
                  onPress={() => onUpload(open.item.docType, title)}
                  align="flex-start"
                />
                <LinkButton
                  testID={`requests-dont-have-${open.item.id}`}
                  label={t('requests.client.dontHave')}
                  onPress={() => onDontHave(open)}
                  align="flex-start"
                />
              </View>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

/** The accountant's view of what they asked for (N12): each item with its state, and "withdraw" for an open request. */
export function SentRequestList({
  requests,
  titleOf,
  onWithdraw,
}: {
  requests: DocumentRequest[];
  titleOf: TitleOf;
  onWithdraw: (requestId: string) => void;
}) {
  const { t } = useI18n();
  const colors = useColors();
  const open = requests.filter((r) => r.status === 'open');
  if (open.length === 0) return null;
  return (
    <Card>
      <View style={{ gap: space.sm }} testID="requests-sent">
        <Text variant="title" accessibilityRole="header">
          {t('requests.sent.title')}
        </Text>
        {open.map((r) => (
          <View key={r.id} style={{ gap: space.xs }}>
            {r.items.map((i) => (
              <Text key={i.id} testID={`requests-sent-${i.id}`}>
                {`${titleOf(i.docType)}: ${t(STATUS_KEYS[i.status])}`}
              </Text>
            ))}
            <LinkButton
              testID={`requests-withdraw-${r.id}`}
              label={t('requests.sent.withdraw')}
              onPress={() => onWithdraw(r.id)}
              align="flex-start"
              color={colors.error}
            />
          </View>
        ))}
      </View>
    </Card>
  );
}
