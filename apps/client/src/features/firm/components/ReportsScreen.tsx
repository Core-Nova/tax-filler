import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Text } from '../../../components/ui';
import { useColors } from '../../../providers';
import { space } from '../../../theme/tokens';
import { useCopy } from '../hooks/useCopy';
import { useDirectory } from '../hooks/useDirectory';
import { useFirm } from '../hooks/FirmProvider';
import { type ReportParams, defaultParams, useReport } from '../hooks/useReport';
import { canSeeSettings } from '../model/more';
import { REPORTS, type ReportName } from '../model/reports';
import { FirmFrame, LoadGate } from './FirmParts';
import { ReportBody, ReportControls } from './ReportsView';

function ReportData({ name, params }: { name: ReportName; params: ReportParams }) {
  const copyOf = useCopy();
  const colors = useColors();
  const directory = useDirectory();
  const report = useReport(name, params);
  if (report.state.status === 'error' && report.state.forbidden) {
    return (
      <Text color={colors.error} testID="report-forbidden" accessibilityRole="alert">
        {copyOf('firm.reports.forbidden')}
      </Text>
    );
  }
  if (!report.periodOk) return null;
  const state = report.state;
  return (
    <LoadGate
      load={
        state.status === 'ready'
          ? { status: 'ready', data: state.screen }
          : state.status === 'error'
            ? { status: 'error', code: state.code }
            : { status: 'loading' }
      }
      onRetry={report.reload}
    >
      {(screen) => (
        <ReportBody
          name={name}
          screen={screen}
          names={{ client: directory.clientName, member: directory.memberName }}
        />
      )}
    </LoadGate>
  );
}

/** The Reports screen: pick a report, set its period, client or member, read it (AF26). */
export function ReportsScreen() {
  const copyOf = useCopy();
  const directory = useDirectory();
  const { me } = useFirm();
  const [name, setName] = useState<ReportName>(REPORTS[0]);
  const [params, setParams] = useState<ReportParams>(() => defaultParams(new Date()));
  return (
    <FirmFrame title={copyOf('firm.reports.title')}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        <ReportControls
          name={name}
          params={params}
          people={directory.people}
          clients={directory.clients}
          canManage={canSeeSettings(me)}
          onName={setName}
          onParams={setParams}
        />
        <View>
          <ReportData name={name} params={params} />
        </View>
      </ScrollView>
    </FirmFrame>
  );
}
