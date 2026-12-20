import { Image, ScrollView, View } from 'react-native';
import { Text, Tap } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useI18n } from '../../../providers';
import { fixed, radius, space } from '../../../theme/tokens';
import type { ScanPage } from '../model/pages';
import type { SessionAction } from '../model/session';
import { selectedProps } from '../../../components/selectedState';

const THUMB = { width: 64, height: 84 } as const;

function Thumb({
  page,
  index,
  total,
  selected,
  onSelect,
}: {
  page: ScanPage;
  index: number;
  total: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  const label = fill(t('scan.page.label'), { n: index + 1, total });
  return (
    <Tap
      testID={`scan-page-${page.id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...selectedProps(selected, false, 'button')}
      onPress={onSelect}
      style={{
        borderRadius: radius.input,
        borderWidth: 2,
        borderColor: selected ? fixed.scanSelected : 'transparent',
        overflow: 'hidden',
      }}
    >
      <Image source={{ uri: page.uri }} alt="" accessibilityIgnoresInvertColors style={THUMB} />
    </Tap>
  );
}

function Action({
  label,
  short,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  short: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Tap
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: space.md,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text variant="label" color={fixed.scanInk}>
        {short}
      </Text>
    </Tap>
  );
}

/** The pages in order, with controls for the selected one: earlier, later, retake, delete. */
export function PagesStrip({
  pages,
  selectedId,
  dispatch,
}: {
  pages: readonly ScanPage[];
  selectedId: string | null;
  dispatch: (action: SessionAction) => void;
}) {
  const { t } = useI18n();
  if (pages.length === 0) return null;
  const at = pages.findIndex((p) => p.id === selectedId);
  const n = String(at + 1);
  return (
    <View testID="scan-pages" accessibilityLabel={t('scan.pages')} style={{ gap: space.sm }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.sm }}
      >
        {pages.map((page, i) => (
          <Thumb
            key={page.id}
            page={page}
            index={i}
            total={pages.length}
            selected={page.id === selectedId}
            onSelect={() =>
              dispatch({ type: 'select', id: page.id === selectedId ? null : page.id })
            }
          />
        ))}
      </ScrollView>
      {at >= 0 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Action
            testID="scan-earlier"
            label={fill(t('scan.page.earlier'), { n })}
            short="‹"
            disabled={at === 0}
            onPress={() => dispatch({ type: 'shift', id: selectedId as string, step: -1 })}
          />
          <Action
            testID="scan-later"
            label={fill(t('scan.page.later'), { n })}
            short="›"
            disabled={at === pages.length - 1}
            onPress={() => dispatch({ type: 'shift', id: selectedId as string, step: 1 })}
          />
          <Action
            testID="scan-retake"
            label={fill(t('scan.page.retake'), { n })}
            short={t('scan.retake.short')}
            onPress={() => dispatch({ type: 'retake', id: selectedId as string })}
          />
          <Action
            testID="scan-delete"
            label={fill(t('scan.page.delete'), { n })}
            short={t('scan.delete.short')}
            onPress={() => dispatch({ type: 'remove', id: selectedId as string })}
          />
        </View>
      ) : null}
    </View>
  );
}
