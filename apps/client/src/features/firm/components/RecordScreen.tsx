import type { RecordType } from '@taxfiller/api-types';
import { Redirect, useRouter } from 'expo-router';
import { toHref } from '../../../platform';
import { useCallback, useContext, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { space } from '../../../theme/tokens';
import { SheetFrameContext } from '../hooks/useOpenRecord';
import { type SheetTab, sheetHref } from '../model/recordSheet';
import { useCopy } from '../../../i18n/useCopy';
import { openableType } from '../../../api/openableTypes';
import { FirmFrame } from './FirmParts';
import { RecordTabBar, RecordTabsBody } from './RecordSheetTabs';

/** The four tabs of the side sheet, full screen (phone, tablet, web without the frame). */
function LoadedRecord({ type, id }: { type: RecordType; id: string }) {
  const router = useRouter();
  const goBack = useCallback(() => router.back(), [router]);
  const [tab, setTab] = useState<SheetTab>('details');
  return (
    <View style={{ flex: 1, gap: space.md }} testID="record-tabs">
      <RecordTabBar tab={tab} onTab={setTab} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.md }}>
        <RecordTabsBody type={type} id={id} tab={tab} onGone={goBack} />
      </ScrollView>
    </View>
  );
}

/** A firm record on its own full screen with the sheet's four tabs: Details, Comments, History and How it works (AF45). */
export function RecordScreen({ type, id }: { type: string; id: string }) {
  const router = useRouter();
  const copyOf = useCopy();
  const known = openableType(type);
  // In the wide frame a record has no full screen: an old address (a link, a bookmark) opens the sheet over Today.
  if (useContext(SheetFrameContext) && known) {
    return <Redirect href={toHref(sheetHref('/firm', known, id))} />;
  }
  return (
    <FirmFrame
      title={copyOf('firm.record.title')}
      header={
        <LinkButton
          testID="record-back"
          align="flex-start"
          label={copyOf('firm.back')}
          onPress={() => router.back()}
        />
      }
    >
      {known ? (
        <LoadedRecord type={known} id={id} />
      ) : (
        <Text testID="record-unknown">{copyOf('firm.record.notFound')}</Text>
      )}
    </FirmFrame>
  );
}
