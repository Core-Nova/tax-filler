import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useCopy } from '../../../i18n/useCopy';
import { useFirm } from '../hooks/FirmProvider';
import { useLoad } from '../../../api/query/useLoad';
import { useLiveRefresh } from '../hooks/FirmLive';
import { useI18n } from '../../../providers';
import { FirmFrame, LoadGate } from './FirmParts';
import { TodayView } from './TodayView';
import { useOpenRecord } from '../hooks/useOpenRecord';
import { CreateDialog } from './CreateDialog';

/** The Today tab, with My tasks and its New task dialog. */
export function TodayScreen() {
  const router = useRouter();
  const { api } = useFirm();
  const openRecord = useOpenRecord();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { state, reload } = useLoad(() => api.today(), lang);
  useLiveRefresh(reload, [
    'job',
    'triage-item',
    'approval',
    'deadline',
    'timesheet',
    'invoice',
    'meeting',
  ]);
  const open = useCallback((type: string, id: string) => openRecord(type, id), [openRecord]);
  const seeAll = useCallback(() => router.push('/firm/hand-back'), [router]);
  const [creating, setCreating] = useState(false);
  const [tasksKey, setTasksKey] = useState(0);
  const newTask = useCallback(() => {
    setCreating(true);
  }, []);
  const endCreate = useCallback(() => {
    setCreating(false);
  }, []);
  const created = useCallback(() => {
    setTasksKey((n) => n + 1);
  }, []);
  return (
    <View style={{ flex: 1 }}>
      <FirmFrame title={copyOf('firm.today.title')}>
        <LoadGate load={state} onRetry={reload}>
          {(screen) => (
            <TodayView
              screen={screen}
              onRetry={reload}
              onOpen={open}
              onSeeAll={seeAll}
              onNewTask={newTask}
              tasksKey={tasksKey}
            />
          )}
        </LoadGate>
      </FirmFrame>
      {creating ? <CreateDialog flow="task" onClose={endCreate} onCreated={created} /> : null}
    </View>
  );
}
