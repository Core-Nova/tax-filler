import { useCallback } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { useCopy } from '../../../../i18n/useCopy';
import { space } from '../../../../theme/tokens';
import { fire } from '../../accounting/hooks/useCalls';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { useFirm } from '../../hooks/FirmProvider';
import { can } from '../../model/more';
import { useAccountingApi } from '../hooks/useAccountingApi';
import { useVatCalls } from '../hooks/useVatCalls';
import type { AccountingSettings } from '../model/types';
import { VatNoticeLine } from './VatParts';

/** Whether a close needs an approval by a second person: the firm's own choice, made by who manages the firm. */
function SettingRow({
  settings,
  onSaved,
}: Readonly<{ settings: AccountingSettings; onSaved: () => void }>) {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const calls = useVatCalls();
  const { run } = calls;
  const { version, requireApproval } = settings;
  const save = useCallback(async () => {
    const done = await run(() => api.saveSettings(version, !requireApproval));
    if (done) onSaved();
  }, [run, api, version, requireApproval, onSaved]);
  return (
    <>
      <ChipButton
        testID="vat-require-approval"
        label={copyOf(requireApproval ? 'firm.vat.settings.on' : 'firm.vat.settings.off')}
        selected={requireApproval}
        disabled={calls.busy}
        onPress={() => {
          fire(save());
        }}
      />
      <VatNoticeLine notice={calls.notice} onReload={onSaved} testID="vat-settings-notice" />
    </>
  );
}

/** Shown to who manages the firm; it holds for every month that is closed, of VAT and of payroll. */
export function ApprovalSetting() {
  const { me } = useFirm();
  return can(me, 'firm.manage') ? <ApprovalCard /> : null;
}

function ApprovalCard() {
  const api = useAccountingApi();
  const copyOf = useCopy();
  const { state, reload } = useLoad(() => api.settings());
  return (
    <View style={{ paddingTop: space.lg }}>
      <Section
        id="vat-settings"
        title={copyOf('firm.vat.settings.title')}
        note={copyOf('firm.vat.settings.note')}
      >
        <LoadGate load={state} onRetry={reload}>
          {(settings) => <SettingRow settings={settings} onSaved={reload} />}
        </LoadGate>
      </Section>
    </View>
  );
}
