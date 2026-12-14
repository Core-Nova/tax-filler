import { useCallback, useRef, useState } from 'react';
import type { TapRef } from '../../../components/ui';
import type { Step } from '../../../interview/types';
import { SidePanel } from '../components/SidePanel';
import { StageDrawer } from '../components/StageDrawer';
import { StageList } from '../components/StageList';
import type { StageEntry } from '../model/frameLayout';
import { useFrameMode } from './useFrameMode';
import { useFrameSide } from './useFrameSide';

/**
 * Everything a questionnaire screen hands to `InterviewFrame`: the layout mode, the stage list,
 * the side panel, the tablet drawer with the button that opens it (focus returns to that button
 * when the drawer closes). `help` is the explanation of the question in focus.
 */
export function useInterviewFrame(args: {
  step: Step;
  caseId: string | undefined;
  currency: string;
  inView: { block: string; key: string } | undefined;
  help: string;
  /** Opens a question's screen; without it no stage is a link. */
  goToQuestion?: ((key: string) => void) | undefined;
}) {
  const { step, caseId, currency, inView, help } = args;
  const mode = useFrameMode();
  const side = useFrameSide(step, caseId, inView, mode === 'desktop', args.goToQuestion);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const openerRef = useRef<TapRef>(null);

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    // the modal's own restore is not relied on: the opener gets focus once the drawer is gone
    setTimeout(() => (openerRef.current as { focus?: () => void } | null)?.focus?.(), 0);
  }, []);
  const openStage = useCallback(
    (entry: StageEntry) => {
      setDrawerOpen(false);
      side.open(entry);
    },
    [side],
  );

  return {
    mode,
    stages: <StageList entries={side.entries} onOpen={side.open} />,
    panel: (
      <SidePanel estimate={side.estimate} currency={currency} loaded={side.loaded} help={help} />
    ),
    drawer:
      mode === 'tablet' ? (
        <StageDrawer
          visible={drawerOpen}
          entries={side.entries}
          onOpen={openStage}
          onClose={closeDrawer}
        />
      ) : null,
    stageButton:
      mode === 'tablet'
        ? { onPress: () => setDrawerOpen(true), opened: drawerOpen, openerRef }
        : undefined,
  };
}
