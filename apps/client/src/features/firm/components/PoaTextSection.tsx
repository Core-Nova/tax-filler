import type { BffFirmApi } from '@taxfiller/api-types';
import { View } from 'react-native';
import { useLoad } from '../../../api/query/useLoad';
import { Text } from '../../../components/ui';
import { formatDate } from '../../../i18n/dates';
import { useCopy } from '../../../i18n/useCopy';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';

type View_ = BffFirmApi.components['schemas']['PoaTextView'];

/** The names of what the text still needs: `firm.<detail>` of the legal details, else a field of the record. */
function missingNames(copyOf: (key: string) => string, missing: readonly string[]) {
  return missing
    .map((key) =>
      key.startsWith('firm.')
        ? copyOf(`firm.pp.missing.${key}`)
        : copyOf(`firm.poatext.field.${key}`),
    )
    .join(', ');
}

function Body({ data }: Readonly<{ data: View_ }>) {
  const copyOf = useCopy();
  const colors = useColors();
  const { lang } = useI18n();
  const { text, approval, missing } = data;
  return (
    <View style={{ gap: space.sm }} testID="poa-text-firm">
      <Text variant="label" accessibilityRole="header" aria-level={3}>
        {copyOf('firm.poatext.title')}
      </Text>
      {approval ? (
        <Text testID="poa-text-approval">
          {copyOf('firm.poatext.approved', {
            date: formatDate(approval.approvedAt, lang),
            name: approval.signerName,
          })}
        </Text>
      ) : null}
      {approval && !approval.withFullText ? <Text>{copyOf('firm.poatext.noFullText')}</Text> : null}
      {approval && !approval.current ? (
        <Text color={colors.warning}>{copyOf('firm.poatext.outdated')}</Text>
      ) : null}
      {text ? (
        <Text testID="poa-text-body">{text[lang]}</Text>
      ) : (
        <Text testID="poa-text-missing">
          {copyOf('firm.poatext.missing', { fields: missingNames(copyOf, missing) })}
        </Text>
      )}
    </View>
  );
}

/** V45: what the client reads of a power of attorney, on its record; nothing while `portal.journey` is off. */
export function PoaTextSection({ id, version }: Readonly<{ id: string; version: number }>) {
  const { api } = useAuth();
  const { state } = useLoad(
    () =>
      api.request<View_>('GET', `/api/firm/v1/poas/${encodeURIComponent(id)}/text`, undefined, {
        retries: 0,
      }),
    `${id}:${String(version)}`,
  );
  return state.status === 'ready' ? <Body data={state.data} /> : null;
}
