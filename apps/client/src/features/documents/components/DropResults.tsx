import { View } from 'react-native';
import { LinkButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import { type DropItem, summarize } from '../model/dropQueue';
import { UploadProgressBar } from './UploadProgressBar';

const MARK = { waiting: '…', uploading: '↑', done: '✓', failed: '⚠' } as const;

/** Failures a second try cannot mend: the file itself is wrong or gone (the person chooses another). */
const NOT_RETRYABLE = new Set([
  'unsupported_content_type',
  'file_too_large',
  'unreadable_file',
  'file_gone',
  'unsupported_file_type',
  'too_many_pages',
  'malware_detected',
  'polyglot_file',
  'active_content',
]);

type Translate = ReturnType<typeof useI18n>['t'];

type Handlers = { onRetry: (id: number) => void; onCancel: (id: number) => void };

/** What the row says in words: a file waiting for another try says so. */
function wordsFor(item: DropItem, t: Translate): string {
  if (item.state === 'waiting' && (item.attempt ?? 0) > 0) {
    return fill(t('drop.retrying'), { attempt: item.attempt ?? 0 });
  }
  return fill(t(`drop.${item.state}`), { percent: item.percent });
}

/** The spoken name of a row's button: the action and the file it is for. */
function spoken(t: Translate, key: Parameters<Translate>[0], item: DropItem): string {
  return `${t(key)}: ${item.name}`;
}

/** The buttons of a row: a failed file can go again or be removed, a working one can be cancelled. */
function RowActions({ item, onRetry, onCancel }: { item: DropItem } & Handlers) {
  const { t } = useI18n();
  if (item.state === 'done') return null;
  return (
    <View style={{ flexDirection: 'row', gap: space.lg }}>
      {item.state === 'failed' && !NOT_RETRYABLE.has(item.code ?? '') ? (
        <LinkButton
          testID={`drop-retry-${item.id}`}
          label={t('drop.retry')}
          accessibilityLabel={spoken(t, 'drop.retry', item)}
          align="flex-start"
          onPress={() => onRetry(item.id)}
        />
      ) : null}
      <LinkButton
        testID={`drop-cancel-${item.id}`}
        label={item.state === 'failed' ? t('drop.remove') : t('drop.cancel')}
        accessibilityLabel={spoken(
          t,
          item.state === 'failed' ? 'drop.remove' : 'drop.cancel',
          item,
        )}
        align="flex-start"
        onPress={() => onCancel(item.id)}
      />
    </View>
  );
}

/** One file: its name and what happened to it, in words; a working file shows its progress. */
function Row({ item, onRetry, onCancel }: { item: DropItem } & Handlers) {
  const colors = useColors();
  const { t, errorText } = useI18n();
  const words = wordsFor(item, t);
  const failed = item.state === 'failed';
  return (
    <View role="listitem" testID={`drop-row-${item.id}`} style={{ gap: space.xs }}>
      {/* a11y-ok: the mark and the words carry the state, colour is extra */}
      <Text variant="label" color={failed ? colors.error : colors.text}>
        {`${MARK[item.state]} ${item.name}`}
      </Text>
      <Text
        variant="caption"
        color={failed ? colors.error : colors.textSecondary}
        accessibilityRole={failed ? 'alert' : 'text'}
      >
        {failed && item.code ? `${words}: ${errorText(item.code)}` : words}
      </Text>
      {item.state === 'uploading' ? (
        <UploadProgressBar
          testID={`drop-progress-${item.id}`}
          label={`${item.name}: ${t('drop.progress')}`}
          percent={item.percent}
        />
      ) : null}
      <RowActions item={item} onRetry={onRetry} onCancel={onCancel} />
    </View>
  );
}

/**
 * The files given to the drop area, one row each, with a summary read out politely and, while
 * files are working, one bar for the whole list.
 */
export function DropResults({
  items,
  overall = 0,
  onClear,
  onRetry = () => undefined,
  onCancel = () => undefined,
}: {
  items: DropItem[];
  /** Percent for the whole list (see `overallPercent`). */
  overall?: number;
  onClear: () => void;
  onRetry?: (id: number) => void;
  onCancel?: (id: number) => void;
}) {
  const colors = useColors();
  const { t } = useI18n();
  if (items.length === 0) return null;
  const sum = summarize(items);
  return (
    <View testID="drop-results" style={{ gap: space.sm }}>
      <Text
        aria-live="polite"
        color={colors.textSecondary}
        accessibilityRole="header"
        aria-level={2}
        testID="drop-summary"
      >
        {fill(t('drop.summary'), { done: sum.done, total: sum.total, failed: sum.failed })}
      </Text>
      {sum.working > 0 ? (
        <UploadProgressBar testID="drop-overall" label={t('drop.overall')} percent={overall} />
      ) : null}
      <View role="list" aria-label={t('drop.results')} style={{ gap: space.md }}>
        {items.map((item) => (
          <Row key={item.id} item={item} onRetry={onRetry} onCancel={onCancel} />
        ))}
      </View>
      {sum.working === 0 ? (
        <LinkButton
          testID="drop-clear"
          label={t('drop.clear')}
          align="flex-start"
          onPress={onClear}
        />
      ) : null}
    </View>
  );
}
