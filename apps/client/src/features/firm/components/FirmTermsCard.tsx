import type { LegalAcceptance, LegalAcceptances } from '@taxfiller/api-types';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../../../api/client';
import { Card, LinkButton, PrimaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { toHref } from '../../../platform';
import { useAuth, useColors, useI18n } from '../../../providers';
import { TermsBoxes, useTermsChoice } from '../../accountantTerms';
import { formatDay, legalPath, legalTitle } from '../../legal';
import { space } from '../../../theme/tokens';
import {
  acceptForFirm,
  acceptingMembersQuery,
  firmAcceptancesQuery,
} from '../api/legalAcceptanceQueries';
import { useFirm } from '../hooks/FirmProvider';
import { acceptorName, asAccountantDocument, openDocuments } from '../model/firmTerms';

/** One document: the version in force, what was accepted, when and by whom, and the link to its text. */
function DocumentLine({ row, who }: Readonly<{ row: LegalAcceptance; who: string }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  const router = useRouter();
  const document = asAccountantDocument(row.document);
  if (!document) return null;
  const newer = row.acceptedVersion !== null && row.acceptedVersion !== row.currentVersion;
  const changes = newer ? row.changes[lang] : undefined;
  return (
    <View style={{ gap: space.xs }} testID={`firm-terms-${document}`}>
      <LinkButton
        testID={`firm-terms-link-${document}`}
        align="flex-start"
        label={t(legalTitle(document))}
        onPress={() => {
          router.push(toHref(legalPath(document)));
        }}
      />
      <Text variant="caption" color={colors.textSecondary}>
        {fill(t('firm.terms.current'), { version: row.currentVersion })}
      </Text>
      <Text testID={`firm-terms-state-${document}`}>
        {row.acceptedVersion && row.acceptedAt
          ? fill(t('firm.terms.accepted'), {
              version: row.acceptedVersion,
              date: formatDay(row.acceptedAt.slice(0, 10), lang),
              name: who,
            })
          : t('firm.terms.none')}
      </Text>
      {newer && row.appliesOn && !row.requiresAcceptance ? (
        <Text variant="caption">
          {fill(t('firm.terms.newer'), { date: formatDay(row.appliesOn, lang) })}
        </Text>
      ) : null}
      {changes ? <Text variant="caption">{fill(t('firm.terms.changes'), { changes })}</Text> : null}
    </View>
  );
}

/** A partner's boxes for what is open, and sending them. */
function AcceptForm({ data }: Readonly<{ data: LegalAcceptances }>) {
  const { api } = useAuth();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const client = useQueryClient();
  const choice = useTermsChoice(openDocuments(data.documents));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const send = useCallback(async () => {
    const acceptances = choice.collect();
    if (sending || !acceptances) return;
    setSending(true);
    setError(undefined);
    try {
      await acceptForFirm(api, acceptances);
      setDone(true);
      await client.invalidateQueries({ queryKey: firmAcceptancesQuery(api).queryKey });
    } catch (e) {
      const code = e instanceof ApiError ? e.code : 'generic';
      if (code === 'outdated_version') {
        choice.outdated();
        await client.invalidateQueries({ queryKey: firmAcceptancesQuery(api).queryKey });
      } else setError(code);
    } finally {
      setSending(false);
    }
  }, [api, client, choice, sending]);

  if (choice.documents.length === 0) {
    return done ? (
      <Text accessibilityRole="alert" testID="firm-terms-done">
        {t('firm.terms.done')}
      </Text>
    ) : null;
  }
  return (
    <View style={{ gap: space.md }}>
      <TermsBoxes choice={choice} />
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="firm-terms-error">
          {errorText(error)}
        </Text>
      ) : null}
      <PrimaryButton
        testID="firm-terms-accept"
        label={t('firm.terms.accept')}
        loading={sending}
        onPress={() => void send()}
      />
    </View>
  );
}

/** Who accepted each row, in words. */
function useAcceptorNames(rows: readonly LegalAcceptance[]) {
  const { api } = useAuth();
  const { me } = useFirm();
  const { t } = useI18n();
  const needed = rows.some((row) => row.acceptedBy !== null);
  const members = useQuery(acceptingMembersQuery(api, needed));
  const items = members.data?.items;
  return useCallback(
    (row: LegalAcceptance) => {
      const found = acceptorName(items ?? [], row.acceptedBy, me.memberId);
      if (found?.you) return t('firm.terms.you');
      return found?.name ?? t('firm.terms.someMember');
    },
    [items, me.memberId, t],
  );
}

/** V46, firm settings: what the firm accepted of its contract, by whom, and for a partner the way to accept. */
export function FirmTermsCard() {
  const { api } = useAuth();
  const { me } = useFirm();
  const { t } = useI18n();
  const colors = useColors();
  const query = useQuery(firmAcceptancesQuery(api));
  const rows = query.data?.documents ?? [];
  const whoOf = useAcceptorNames(rows);
  if (query.isPending) return null;
  return (
    <Card>
      <View style={{ gap: space.md }} testID="firm-terms-card">
        <Text variant="answer" accessibilityRole="header">
          {t('firm.terms.title')}
        </Text>
        {query.data ? (
          <>
            {rows.map((row) => (
              <DocumentLine key={row.document} row={row} who={whoOf(row)} />
            ))}
            {me.roles.includes('partner') ? (
              <AcceptForm data={query.data} />
            ) : (
              <Text color={colors.textSecondary}>{t('firm.terms.partnerOnly')}</Text>
            )}
          </>
        ) : (
          <>
            <Text color={colors.error} accessibilityRole="alert">
              {t('firm.terms.loadFailed')}
            </Text>
            <LinkButton
              testID="firm-terms-retry"
              label={t('common.tryAgain')}
              onPress={() => void query.refetch()}
            />
          </>
        )}
      </View>
    </Card>
  );
}
