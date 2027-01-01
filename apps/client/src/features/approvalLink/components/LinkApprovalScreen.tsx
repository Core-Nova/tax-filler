import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import {
  Card,
  Field,
  LinkButton,
  PrimaryButton,
  Screen,
  SecondaryButton,
  Text,
} from '../../../components/ui';
import { useAuth, useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { formatMoney } from '../../finish';
import { type LinkApproval, useLinkApproval } from '../hooks/useLinkApproval';
import {
  type LinkCase,
  isCode,
  labelOf,
  reasonOk,
  resultKind,
  visibleRows,
} from '../model/approvalLink';
import '../../../i18n/approvalLinkCatalog';

/**
 * The page keeps its address (which holds the link token) out of every request it makes: a `no-referrer` policy in the
 * document, on top of the `Referrer-Policy` header the gateway sends.
 */
function useNoReferrer() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const meta = document.createElement('meta');
    meta.name = 'referrer';
    meta.content = 'no-referrer';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

function ErrorLine({ code }: { code: string | undefined }) {
  const { errorText } = useI18n();
  const colors = useColors();
  if (!code) return null;
  return (
    <Text color={colors.error} accessibilityRole="alert" testID="link-error">
      {errorText(code)}
    </Text>
  );
}

function StartStep({ flow }: { flow: LinkApproval }) {
  const { t } = useI18n();
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="link-send-code"
            label={t('approvalLink.sendCode')}
            loading={flow.busy}
            onPress={flow.requestCode}
          />
          {flow.codeSent ? (
            <LinkButton
              testID="link-have-code"
              label={t('approvalLink.haveCode')}
              onPress={flow.enterCode}
            />
          ) : null}
        </>
      }
    >
      <Text variant="question" accessibilityRole="header" testID="link-title">
        {t('approvalLink.title')}
      </Text>
      <Text>{t('approvalLink.intro')}</Text>
      <ErrorLine code={flow.error} />
    </Screen>
  );
}

function CodeStep({ flow }: { flow: LinkApproval }) {
  const { t } = useI18n();
  const [code, setCode] = useState('');
  return (
    <Screen
      footer={
        <>
          <PrimaryButton
            testID="link-verify"
            label={t('approvalLink.verify')}
            loading={flow.busy}
            disabled={!isCode(code)}
            onPress={() => flow.verify(code)}
          />
          <LinkButton
            testID="link-resend"
            label={t('approvalLink.resend')}
            onPress={flow.requestCode}
          />
        </>
      }
    >
      <Text variant="question" accessibilityRole="header">
        {t('approvalLink.codeTitle')}
      </Text>
      <Text>{t('approvalLink.codeIntro')}</Text>
      <Field
        testID="link-code"
        label={t('approvalLink.code')}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
      />
      <ErrorLine code={flow.error} />
    </Screen>
  );
}

function Summary({ theCase }: { theCase: LinkCase }) {
  const { t, lang } = useI18n();
  const kind = resultKind(theCase.result);
  const amount = theCase.result?.result;
  const shown =
    amount && kind !== 'unknown'
      ? formatMoney(amount.replace('-', ''), theCase.currency, lang)
      : null;
  return (
    <Card>
      <Text testID="link-year">
        {t('approvalLink.year').replace('{year}', String(theCase.taxYear))}
      </Text>
      {shown ? (
        <Text variant="question" accessibilityRole="header" aria-live="polite" testID="link-result">
          {`${t(`approvalLink.result.${kind}` as 'approvalLink.result.pay')} ${shown}`}
        </Text>
      ) : null}
      {visibleRows(theCase.formRows).map((row) => (
        <View
          key={row.code}
          style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}
        >
          <Text style={{ flex: 1 }}>{labelOf(row, lang)}</Text>
          <Text testID={`link-row-${row.code}`}>
            {formatMoney(row.value, theCase.currency, lang)}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function ReviewStep({ flow, theCase }: { flow: LinkApproval; theCase: LinkCase }) {
  const { t } = useI18n();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const footer = declining ? (
    <>
      <PrimaryButton
        testID="link-decline-send"
        label={t('approvalLink.declineSend')}
        loading={flow.busy}
        disabled={!reasonOk(reason)}
        onPress={() => flow.decide('decline', reason)}
      />
      <LinkButton
        testID="link-decline-cancel"
        label={t('approvalLink.cancel')}
        onPress={() => setDeclining(false)}
      />
    </>
  ) : (
    <>
      <PrimaryButton
        testID="link-approve"
        label={t('approvalLink.approve')}
        loading={flow.busy}
        onPress={() => flow.decide('approve')}
      />
      <SecondaryButton
        testID="link-decline"
        label={t('approvalLink.decline')}
        onPress={() => setDeclining(true)}
      />
    </>
  );
  return (
    <Screen scroll footer={footer}>
      <Text variant="question" accessibilityRole="header">
        {t('approvalLink.reviewTitle')}
      </Text>
      <Summary theCase={theCase} />
      <Text>{t('approvalLink.notAdvice')}</Text>
      {declining ? (
        <Field
          testID="link-reason"
          label={t('approvalLink.reason')}
          hint={t('approvalLink.reasonHint')}
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={500}
        />
      ) : null}
      <ErrorLine code={flow.error} />
    </Screen>
  );
}

function EndStep({ testID, text }: { testID: string; text: string }) {
  const { t } = useI18n();
  return (
    <Screen>
      <Text variant="question" accessibilityRole="header">
        {t('approvalLink.title')}
      </Text>
      <Text testID={testID}>{text}</Text>
    </Screen>
  );
}

/**
 * A managed client's approval page (AC07, `/approve/<token>` from the mail; flag `accountant.client_approval_link`):
 * a code sent to the same address, then the prepared return and approve or decline with a reason. No account and no
 * session: the approval lasts 15 minutes and ends with the decision.
 */
export function LinkApprovalScreen({ token }: { token: string | undefined }) {
  const { api } = useAuth();
  const { t } = useI18n();
  useNoReferrer();
  const flow = useLinkApproval(api, token);
  if (flow.step === 'gone') return <EndStep testID="link-gone" text={t('approvalLink.gone')} />;
  if (flow.step === 'done') {
    const done =
      flow.decision === 'approve' ? t('approvalLink.approved') : t('approvalLink.declined');
    return <EndStep testID="link-done" text={done} />;
  }
  if (flow.step === 'review' && flow.theCase)
    return <ReviewStep flow={flow} theCase={flow.theCase} />;
  if (flow.step === 'code') return <CodeStep flow={flow} />;
  if (flow.step === 'start') return <StartStep flow={flow} />;
  return <EndStep testID="link-opening" text={t('approvalLink.opening')} />;
}
