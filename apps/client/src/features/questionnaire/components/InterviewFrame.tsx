import { type ComponentRef, type ReactNode, type RefObject, useCallback, useRef } from 'react';
import { ScrollView, type ViewStyle, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '../../../providers';
import { size, space } from '../../../theme/tokens';
import { FRAME_GAP as GAP, FRAME_MAX, type FrameMode } from '../model/frameLayout';
import { SkipLink } from './SkipLink';

/** Style for the question column in desktop mode: it sits between the two side columns. */
const desktopColumn: ViewStyle = {
  width: 'auto',
  maxWidth: size.contentWidth,
  alignSelf: 'stretch',
  paddingHorizontal: 0,
  marginLeft: size.stageList + GAP,
  marginRight: size.sidePanel + GAP,
};

/** A side column laid over the frame's edge; the question column is first in the source order. */
function SideColumn({
  side,
  width,
  label,
  children,
}: {
  side: 'left' | 'right';
  width: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <View
      testID={`frame-${label}`}
      style={{ position: 'absolute', top: 0, bottom: 0, width, [side]: size.screenPadding }}
    >
      <ScrollView contentContainerStyle={{ paddingTop: space.lg, paddingBottom: space.xl }}>
        {children}
      </ScrollView>
    </View>
  );
}

export interface InterviewFrameProps {
  mode: FrameMode;
  /** The reassurance strip; visually on top, last in the source order from the tablet width. */
  strip: ReactNode;
  /** Stage list (desktop). */
  stages: ReactNode;
  /** Side panel (desktop). */
  panel: ReactNode;
  /** Style of the question column on a phone; tablets use it as it is, desktops add the margins. */
  columnStyle: ViewStyle;
  /** The whole page scrolls (block page) instead of the question area alone. */
  scroll?: boolean;
  columnTestID?: string;
  children: ReactNode;
}

/** Skip link target: the question column, which takes focus on a press. */
function useColumnFocus(): { ref: RefObject<ComponentRef<typeof View> | null>; focus: () => void } {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const focus = useCallback(() => (ref.current as { focus?: () => void } | null)?.focus?.(), []);
  return { ref, focus };
}

/**
 * The questionnaire frame. Phone (under 600): the strip, then one column, as always. Tablet
 * (600 to 1167): one centred column with the stage drawer. Desktop (1168 and up): stage list 240 | question column up
 * to 640 | side panel 280. The source order is skip link, question column, stage list, side panel,
 * strip, so the keyboard reaches the question first; `order` puts the strip back on top on screen.
 * The tree has the same shape in every mode (keyed), so resizing keeps what was typed.
 */
export function InterviewFrame(props: InterviewFrameProps) {
  const { mode, strip, stages, panel, columnStyle, scroll = false, children } = props;
  const colors = useColors();
  const column = useColumnFocus();
  const desktop = mode === 'desktop';
  const framed = mode !== 'phone';
  const body = (
    <View
      key="frame"
      style={{
        flex: scroll ? undefined : 1,
        width: '100%',
        alignSelf: 'center',
        ...(desktop ? { maxWidth: FRAME_MAX, paddingHorizontal: size.screenPadding } : {}),
      }}
    >
      <View
        ref={column.ref}
        focusable={framed}
        tabIndex={framed ? -1 : undefined}
        testID={props.columnTestID ?? 'question-column'}
        style={[columnStyle, desktop ? desktopColumn : null]}
      >
        {children}
      </View>
      {desktop ? (
        <>
          <SideColumn side="left" width={size.stageList} label="stages">
            {stages}
          </SideColumn>
          <SideColumn side="right" width={size.sidePanel} label="panel">
            {panel}
          </SideColumn>
        </>
      ) : null}
    </View>
  );
  const stripBox = (
    <View key="strip" style={framed ? ({ order: -1 } as ViewStyle) : undefined}>
      {strip}
    </View>
  );
  const scrolled = scroll ? (
    <ScrollView
      key="body"
      style={{ flex: 1 }}
      contentContainerStyle={{ alignItems: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      {body}
    </ScrollView>
  ) : (
    <View key="body" style={{ flex: 1 }}>
      {body}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      {framed
        ? [<SkipLink key="skip" onPress={column.focus} />, scrolled, stripBox]
        : [stripBox, scrolled]}
    </SafeAreaView>
  );
}
