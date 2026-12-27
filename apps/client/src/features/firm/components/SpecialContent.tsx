import type { RecordEnvelope } from '@taxfiller/api-types';
import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { hasStatus } from '../../../api/query/apiError';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { copyOrUndefined } from '../../../i18n/copy';
import { usePlatform } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { radius, space } from '../../../theme/tokens';
import { fileTypeCalls } from '../api/fileTypeCalls';
import { useFirm } from '../hooks/FirmProvider';
import { readFields } from '../model/fileTypes';
import { can } from '../model/more';
import { ChipButton } from './FirmParts';

/** The permission document-service asks for; the button is hidden without it, the service decides. */
const PERMISSION = 'client.special.read';

type Step = 'closed' | 'asked' | 'busy';

/**
 * A press that opens something of a paper with health or criminal data (TX21): first what will be shown and that the
 * opening is recorded, then a second press that does it.
 */
function AskFirst({
  id,
  open,
  question,
  confirm,
  onOpen,
}: Readonly<{
  id: string;
  open: string;
  question: string;
  confirm: string;
  onOpen: () => Promise<void>;
}>) {
  const copyOf = useCopy();
  const colors = useColors();
  const [step, setStep] = useState<Step>('closed');
  const [error, setError] = useState<string | null>(null);
  const run = useCallback(() => {
    setStep('busy');
    setError(null);
    onOpen()
      .then(() => {
        setStep('closed');
      })
      .catch((e: unknown) => {
        setStep('asked');
        setError(
          hasStatus(e, 403) ? 'firm.doctype.special.forbidden' : 'firm.doctype.special.failed',
        );
      });
  }, [onOpen]);
  if (step === 'closed') {
    return (
      <ChipButton
        testID={`${id}-ask`}
        label={open}
        onPress={() => {
          setStep('asked');
        }}
      />
    );
  }
  return (
    <View
      testID={`${id}-question`}
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.card,
        backgroundColor: colors.brandTint,
      }}
    >
      <Text aria-live="polite">{question}</Text>
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID={`${id}-error`}>
          {copyOf(error)}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <ChipButton
          testID={`${id}-confirm`}
          label={confirm}
          disabled={step === 'busy'}
          onPress={run}
        />
        <ChipButton
          testID={`${id}-cancel`}
          label={copyOf('firm.doc.cancel')}
          onPress={() => {
            setStep('closed');
          }}
        />
      </View>
    </View>
  );
}

function useSpecialCalls() {
  const { api } = useAuth();
  const { lang } = useI18n();
  return useMemo(() => fileTypeCalls(api, lang), [api, lang]);
}

/** Downloads a paper with special data (or one version of it) after the question. */
export function SpecialDownload({
  record,
  version,
}: Readonly<{ record: RecordEnvelope; version: number | undefined }>) {
  const copyOf = useCopy();
  const platform = usePlatform();
  const { me } = useFirm();
  const calls = useSpecialCalls();
  const download = useCallback(async () => {
    const { blob, fileName } = await calls.downloadSpecial(record.id, version);
    await platform.files.saveBlob?.((record.data as { name?: string }).name ?? fileName, blob);
  }, [calls, record, version, platform]);
  if (!platform.files.saveBlob || !can(me, PERMISSION)) return null;
  const suffix = version === undefined ? record.id : `${record.id}-${String(version)}`;
  return (
    <AskFirst
      id={`special-file-${suffix}`}
      open={copyOf('firm.doc.download')}
      question={copyOf('firm.doctype.special.askFile')}
      confirm={copyOf('firm.doctype.special.confirmFile')}
      onOpen={download}
    />
  );
}

/** The name of a value the rules read; a key without a text is shown as it is. */
const fieldName = (lang: 'bg' | 'en', key: string): string =>
  copyOrUndefined(lang, `firm.doctype.field.${key}`) ?? key;

/** The values read in a paper with special data, shown after the question and gone again with "Hide". */
export function SpecialValues({ record }: Readonly<{ record: RecordEnvelope }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const colors = useColors();
  const { me } = useFirm();
  const calls = useSpecialCalls();
  // in the memory of this row only, never in the query cache
  const [fields, setFields] = useState<[string, string][] | null>(null);
  const open = useCallback(async () => {
    setFields(readFields(await calls.openSpecial(record.id)));
  }, [calls, record.id]);
  if (!can(me, PERMISSION)) {
    return (
      <Text
        variant="caption"
        color={colors.textSecondary}
        testID={`special-no-access-${record.id}`}
      >
        {copyOf('firm.doctype.special.noAccess')}
      </Text>
    );
  }
  if (fields === null) {
    return (
      <AskFirst
        id={`special-${record.id}`}
        open={copyOf('firm.doctype.special.show')}
        question={copyOf('firm.doctype.special.ask')}
        confirm={copyOf('firm.doctype.special.confirm')}
        onOpen={open}
      />
    );
  }
  return (
    <View style={{ gap: space.xs }} testID={`special-values-${record.id}`} aria-live="polite">
      {fields.length === 0 ? <Text>{copyOf('firm.doctype.special.nothing')}</Text> : null}
      {fields.map(([key, value]) => (
        <Text key={key}>{`${fieldName(lang, key)}: ${value}`}</Text>
      ))}
      <ChipButton
        testID={`special-hide-${record.id}`}
        label={copyOf('firm.doctype.special.hide')}
        onPress={() => {
          setFields(null);
        }}
      />
    </View>
  );
}
