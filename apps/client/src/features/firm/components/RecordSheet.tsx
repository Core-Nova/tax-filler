import { useEffect, useState } from 'react';
import type { SheetTab, SheetTarget } from '../model/recordSheet';
import { useCopy } from '../hooks/useCopy';
import { RecordTabBar, RecordTabsBody } from './RecordSheetTabs';
import { SideSheet } from './SideSheet';

/**
 * A record in a right side sheet over the wide workspace frame (AF45). The list behind stays mounted and visible; the
 * sheet's address is the list's address with `record=<type>:<id>`. Esc and Close shut it and focus returns to the row
 * that opened it. Switching to another row keeps the sheet and loads the other record.
 */
export function RecordSheet({ target, onClose }: { target: SheetTarget; onClose: () => void }) {
  const copyOf = useCopy();
  const [tab, setTab] = useState<SheetTab>('details');
  useEffect(() => setTab('details'), [target.type, target.id]);
  return (
    <SideSheet
      testID="record-sheet"
      title={copyOf('firm.sheet.label')}
      onClose={onClose}
      focusKey={`${target.type}:${target.id}`}
      tabs={<RecordTabBar tab={tab} onTab={setTab} />}
    >
      <RecordTabsBody
        key={`${target.type}:${target.id}`}
        type={target.type}
        id={target.id}
        tab={tab}
        onGone={onClose}
      />
    </SideSheet>
  );
}
