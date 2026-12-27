import type { RegistrationTerm, RegistrationType } from '@taxfiller/api-types';
import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { Text } from '../../../components/ui';
import { useCopy } from '../../../i18n/useCopy';
import { localText } from '../../../interview/logic';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { registrationTypesQuery } from '../api/registrationQueries';
import { moneyLine } from '../model/engagements';
import { type Channel, termLine } from '../model/registrations';

/** The kinds of registration of the country; empty while they load or when they could not be read. */
export function useRegistrationTypes() {
  const { api } = useAuth();
  const query = useQuery(registrationTypesQuery(api));
  const types = query.data?.types ?? [];
  return {
    types,
    typeOf: (key: string | undefined) => types.find((t) => t.key === key),
    failed: query.isError,
    error: query.error,
    reload: () => {
      void query.refetch();
    },
  };
}

/** "Check this": a value only secondary sources gave. The words carry the meaning, the colour is extra. */
export function VerifyMark({ text, testID }: Readonly<{ text: string; testID?: string }>) {
  const colors = useColors();
  return (
    <Text variant="caption" color={colors.warning} testID={testID}>
      {text}
    </Text>
  );
}

/** The term in words with the article that sets it. */
export function TermText({ term }: Readonly<{ term: RegistrationTerm | undefined }>) {
  const copyOf = useCopy();
  const line = termLine(term);
  if (!line) return <Text>{copyOf('firm.regs.term.none')}</Text>;
  return (
    <>
      <Text>{[copyOf(line.key, line.values), term?.law].filter(Boolean).join(' · ')}</Text>
      {term?.verify ? <VerifyMark text={copyOf('firm.regs.term.verify')} /> : null}
    </>
  );
}

function Lines({ title, lines }: Readonly<{ title: string; lines: string[] }>) {
  if (lines.length === 0) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="label">{title}</Text>
      {lines.map((line) => (
        <Text key={line}>{`• ${line}`}</Text>
      ))}
    </View>
  );
}

/** What a kind means before anything is filled in: where it goes, its term, its fee and what to check first. */
export function KindFacts({
  type,
  channel,
  withDocuments = false,
}: Readonly<{ type: RegistrationType; channel: Channel; withDocuments?: boolean }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  const place = [
    copyOf(`firm.regs.authority.${type.authority}`),
    type.form ? copyOf('firm.regs.form', { form: type.form }) : '',
  ];
  return (
    <View style={{ gap: space.sm }} testID="regs-kind-facts">
      <Text>{place.filter(Boolean).join(' · ')}</Text>
      <TermText term={type.term} />
      {type.fee ? (
        <Text>{copyOf('firm.regs.feeLine', { amount: moneyLine(type.fee[channel]) })}</Text>
      ) : (
        <Text>{copyOf('firm.regs.fee.unknown')}</Text>
      )}
      {type.fee?.verify ? (
        <VerifyMark text={copyOf('firm.regs.fee.verify')} testID="regs-kind-fee-verify" />
      ) : null}
      {type.note ? <Text>{localText(type.note, lang)}</Text> : null}
      <Lines
        title={copyOf('firm.regs.checks')}
        lines={type.checks.map((check) => localText(check, lang))}
      />
      {withDocuments ? (
        <Lines
          title={copyOf('firm.regs.documents')}
          lines={type.documents.map((d) => localText(d.name, lang))}
        />
      ) : null}
    </View>
  );
}
