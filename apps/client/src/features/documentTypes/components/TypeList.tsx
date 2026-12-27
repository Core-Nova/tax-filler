import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { type ReactNode, useMemo, useState } from 'react';
import { View } from 'react-native';
import { Field, Tap, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { radius, size, space, stroke } from '../../../theme/tokens';
import { searchTypes } from '../model/searchTypes';
import { type TypeBook, type TypeGroup, groupsOf } from '../model/typeBook';
import { TypeRow } from './TypeRow';

interface Pick {
  selected: string | undefined;
  onSelect: (type: DocumentTypeInfo) => void;
}

/** Rows under a small header: recognised, recently used, the types found. */
export function TypeRows({
  section,
  title,
  items,
  selected,
  onSelect,
}: Readonly<{ section: string; title: string; items: DocumentTypeInfo[] } & Pick>) {
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID={`types-${section}`}>
      <Text variant="label" color={colors.textSecondary} accessibilityRole="header" aria-level={3}>
        {title}
      </Text>
      {items.map((type) => (
        <TypeRow
          key={type.docType}
          type={type}
          section={section}
          selected={type.docType === selected}
          onPress={() => {
            onSelect(type);
          }}
        />
      ))}
    </View>
  );
}

/** One group: a button that opens and closes it, and its types while it is open. */
function Group({
  entry,
  open,
  onToggle,
  selected,
  onSelect,
}: Readonly<{ entry: TypeGroup; open: boolean; onToggle: () => void } & Pick>) {
  const { lang } = useI18n();
  const colors = useColors();
  const { group, items } = entry;
  const title = `${localText(group.title, lang)} (${String(items.length)})`;
  return (
    <View style={{ gap: space.sm }}>
      <Tap
        testID={`type-group-${group.key}`}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        aria-expanded={open}
        onPress={onToggle}
        style={({ pressed }) => ({
          minHeight: size.touchTarget,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: space.md,
          paddingHorizontal: space.lg,
          borderRadius: radius.card,
          borderWidth: stroke.regular,
          borderColor: colors.border,
          backgroundColor: pressed || open ? colors.surfaceMuted : colors.surface,
        })}
      >
        <View style={{ flex: 1, paddingVertical: space.sm }}>
          <Text variant="label">{title}</Text>
        </View>
        <Text variant="label" color={colors.brand}>
          {open ? '−' : '+'}
        </Text>
      </Tap>
      {open
        ? items.map((type) => (
            <TypeRow
              key={type.docType}
              type={type}
              section={group.key}
              selected={type.docType === selected}
              onPress={() => {
                onSelect(type);
              }}
            />
          ))
        : null}
    </View>
  );
}

function Hits({
  book,
  text,
  selected,
  onSelect,
}: Readonly<{ book: TypeBook; text: string } & Pick>) {
  const { t } = useI18n();
  const colors = useColors();
  const hits = useMemo(() => searchTypes(book, text), [book, text]);
  if (hits.total === 0) {
    return (
      <Text testID="types-none" aria-live="polite">
        {t('doctype.pick.none')}
      </Text>
    );
  }
  const cut = hits.total > hits.items.length;
  const line = cut
    ? fill(t('doctype.pick.more'), { shown: hits.items.length, total: hits.total })
    : fill(t('doctype.pick.count'), { count: hits.total });
  return (
    <View style={{ gap: space.sm }} testID="types-found">
      <Text variant="caption" color={colors.textSecondary} aria-live="polite" testID="types-count">
        {line}
      </Text>
      {hits.items.map((type) => (
        <TypeRow
          key={type.docType}
          type={type}
          section="found"
          selected={type.docType === selected}
          onPress={() => {
            onSelect(type);
          }}
        />
      ))}
    </View>
  );
}

/**
 * The searchable list of types: the search field, then what was found; without a search `first` (recognised, recently
 * used) and the groups, one open at a time.
 */
export function TypeList({
  book,
  first,
  selected,
  onSelect,
}: Readonly<{ book: TypeBook; first: ReactNode } & Pick>) {
  const { t } = useI18n();
  const colors = useColors();
  const [text, setText] = useState('');
  const [open, setOpen] = useState<string | undefined>(undefined);
  const groups = useMemo(() => groupsOf(book), [book]);
  const pick = { selected, onSelect };
  return (
    <View style={{ gap: space.lg }}>
      <Field
        testID="type-search"
        label={t('doctype.pick.search')}
        hint={t('doctype.pick.searchHint')}
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
      />
      {text.trim() !== '' ? (
        <Hits book={book} text={text} {...pick} />
      ) : (
        <>
          {first}
          <View style={{ gap: space.sm }} testID="types-groups">
            <Text
              variant="label"
              color={colors.textSecondary}
              accessibilityRole="header"
              aria-level={3}
            >
              {t('doctype.pick.all')}
            </Text>
            {groups.map((entry) => (
              <Group
                key={entry.group.key}
                entry={entry}
                open={open === entry.group.key}
                onToggle={() => {
                  setOpen(open === entry.group.key ? undefined : entry.group.key);
                }}
                {...pick}
              />
            ))}
          </View>
        </>
      )}
    </View>
  );
}
