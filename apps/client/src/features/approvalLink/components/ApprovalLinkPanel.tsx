import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { Card, SecondaryButton, Text } from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { useFlag } from '../../flags/useFlag';
import { listApprovalLinks, sendApprovalLink } from '../api/approvalLinkApi';
import { type LinkRecord, canSend, latestState } from '../model/approvalLink';
import '../../../i18n/approvalLinkCatalog';

interface PanelProps {
  caseId: string;
  status: string;
  version: number;
}

/** The links of the case, read once and after each send; a failed read shows nothing rather than a wrong state. */
function useLinks(caseId: string, active: boolean) {
  const { api } = useAuth();
  const [items, setItems] = useState<LinkRecord[] | undefined>(undefined);
  const reload = useCallback(async () => {
    try {
      setItems(await listApprovalLinks(api, caseId));
    } catch {
      setItems(undefined);
    }
  }, [api, caseId]);
  useEffect(() => {
    if (active) void reload();
  }, [active, reload]);
  return { items, reload };
}

/**
 * "Send the approval link" on the review of a return that waits for a managed client (AC07): only while the accountant
 * acts as the client's custodian and the flag `accountant.client_approval_link` is on. Shows the state of the newest
 * link (sent, used, expired, locked, revoked, or for an older version) and sends a new one; the link itself is mailed
 * by identity-service and never shown here.
 */
export function ApprovalLinkPanel({ caseId, status, version }: PanelProps) {
  const { state, api } = useAuth();
  const { t, errorText } = useI18n();
  const colors = useColors();
  const enabled = useFlag('accountant.client_approval_link');
  const custody = state.status === 'signedIn' && state.me.acting?.kind === 'custody';
  const active = enabled && custody && status === 'awaiting_client_approval';
  const { items, reload } = useLinks(caseId, active);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);

  const send = useCallback(async () => {
    setBusy(true);
    setError(undefined);
    try {
      await sendApprovalLink(api, caseId);
      await reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.code : 'generic');
    } finally {
      setBusy(false);
    }
  }, [api, caseId, reload]);

  if (!active) return null;
  const latest = latestState(items ?? [], version);
  return (
    <Card>
      <Text variant="label" accessibilityRole="header">
        {t('approvalLink.panelTitle')}
      </Text>
      <Text testID="link-state">
        {t(`approvalLink.state.${latest.state}` as 'approvalLink.state.none')}
      </Text>
      {canSend(latest.state) ? (
        <SecondaryButton
          testID="link-send"
          label={latest.state === 'none' ? t('approvalLink.send') : t('approvalLink.sendAgain')}
          onPress={() => void (busy ? undefined : send())}
        />
      ) : null}
      {error ? (
        <Text color={colors.error} accessibilityRole="alert" testID="link-send-error">
          {errorText(error)}
        </Text>
      ) : null}
    </Card>
  );
}
