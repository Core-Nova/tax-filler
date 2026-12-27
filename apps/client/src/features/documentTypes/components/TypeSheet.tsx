import type { DocumentTypeInfo } from '@taxfiller/api-types';
import { type ReactNode, useCallback, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { BottomSheet } from '../../../components/BottomSheet';
import { LinkButton, PrimaryButton, SecondaryButton, Text } from '../../../components/ui';
import { fill } from '../../../documents/logic';
import { localText } from '../../../interview/logic';
import { useColors, useI18n } from '../../../providers';
import { space } from '../../../theme/tokens';
import type { TypesAudience } from '../api/documentTypeQueries';
import type { TypesState } from '../hooks/useDocumentTypes';
import { useRecentTypes } from '../hooks/useRecentTypes';
import { recentItems } from '../model/recentTypes';
import { type TypeBook, typeOf } from '../model/typeBook';
import { TypeList, TypeRows } from './TypeList';

/** What the scan took the document for; `confidence` from 0 to 1 where the service says it. */
export interface Recognised {
  docType: string;
  confidence?: number;
}

interface TypeSheetProps {
  visible: boolean;
  types: TypesState;
  audience: TypesAudience;
  /** The type the document has now. */
  current: string | undefined;
  recognised: Recognised | undefined;
  confirmLabel: string;
  busy?: boolean;
  /** What went wrong with the last press of the main button, in words. */
  problem?: string;
  /** What the app does with a type (and for a firm how long it is kept), shown once a type is chosen. */
  facts: (type: DocumentTypeInfo) => ReactNode;
  /** "I do not know": only where a file is still to come. */
  onUnsure?: () => void;
  onPick: (type: DocumentTypeInfo) => void;
  onClose: () => void;
}

/** Loading, offline or an error in place of the list; Close is always there. */
function NotReady({ types }: Readonly<{ types: Exclude<TypesState, { status: 'ready' }> }>) {
  const { t } = useI18n();
  if (!('retry' in types)) {
    return (
      <Text aria-live="polite" testID="types-loading">
        {t('doctype.loading')}
      </Text>
    );
  }
  return (
    <View style={{ gap: space.md }} accessibilityRole="alert" testID={`types-${types.status}`}>
      <Text>{t(types.status === 'offline' ? 'doctype.offline' : 'doctype.error')}</Text>
      <PrimaryButton
        testID="types-retry"
        label={t('common.tryAgain')}
        onPress={() => {
          types.retry();
        }}
      />
    </View>
  );
}

/** Recognised, chosen now and recently used, above the groups. */
function FirstChoices({
  book,
  props,
  recent,
  selected,
  onSelect,
}: Readonly<{
  book: TypeBook;
  props: TypeSheetProps;
  recent: DocumentTypeInfo[];
  selected: string | undefined;
  onSelect: (type: DocumentTypeInfo) => void;
}>) {
  const { t } = useI18n();
  const seen = typeOf(book, props.recognised?.docType);
  const now = typeOf(book, props.current);
  const sure = props.recognised?.confidence;
  const pick = { selected, onSelect };
  return (
    <>
      {seen ? (
        <TypeRows
          section="recognised"
          title={
            sure === undefined
              ? t('doctype.pick.recognised')
              : fill(t('doctype.pick.recognisedSure'), { percent: Math.round(sure * 100) })
          }
          items={[seen]}
          {...pick}
        />
      ) : null}
      {now && now !== seen ? (
        <TypeRows section="now" title={t('doctype.pick.now')} items={[now]} {...pick} />
      ) : null}
      {recent.length > 0 ? (
        <TypeRows section="recent" title={t('doctype.pick.recent')} items={recent} {...pick} />
      ) : null}
    </>
  );
}

/** The chosen type with what happens to the document, and the button that goes on with it. */
function Chosen({ type, props }: Readonly<{ type: DocumentTypeInfo; props: TypeSheetProps }>) {
  const { t, lang } = useI18n();
  const colors = useColors();
  return (
    <View style={{ gap: space.sm }} testID="type-chosen">
      <Text variant="label" aria-live="polite">
        {fill(t('doctype.pick.chosen'), { title: localText(type.title, lang) })}
      </Text>
      {props.facts(type)}
      {props.problem ? (
        <Text color={colors.error} accessibilityRole="alert" testID="type-problem">
          {props.problem}
        </Text>
      ) : null}
      <PrimaryButton
        testID="type-confirm"
        label={props.confirmLabel}
        loading={props.busy === true}
        onPress={() => {
          props.onPick(type);
        }}
      />
    </View>
  );
}

function SheetBody({ props }: Readonly<{ props: TypeSheetProps }>) {
  const { t } = useI18n();
  const { types } = props;
  const { recent, remember } = useRecentTypes(props.audience);
  const book = types.status === 'ready' ? types.book : undefined;
  const [picked, setPicked] = useState<string | undefined>(undefined);
  // the type the document has, else the recognised one, is chosen from the start; a press on another row replaces it
  const chosen =
    typeOf(book, picked) ?? typeOf(book, props.current) ?? typeOf(book, props.recognised?.docType);
  const { onPick } = props;
  const select = useCallback((type: DocumentTypeInfo) => {
    setPicked(type.docType);
  }, []);
  const confirm = useCallback(
    (type: DocumentTypeInfo) => {
      remember(type);
      onPick(type);
    },
    [remember, onPick],
  );
  return (
    <>
      <Text variant="title" accessibilityRole="header">
        {t('doctype.pick.title')}
      </Text>
      {types.status === 'ready' ? (
        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ gap: space.lg }}
          keyboardShouldPersistTaps="handled"
          testID="type-scroll"
        >
          <TypeList
            book={types.book}
            selected={chosen?.docType}
            onSelect={select}
            first={
              <FirstChoices
                book={types.book}
                props={props}
                recent={recentItems(types.book, recent)}
                selected={chosen?.docType}
                onSelect={select}
              />
            }
          />
        </ScrollView>
      ) : (
        <NotReady types={types} />
      )}
      {chosen ? <Chosen type={chosen} props={{ ...props, onPick: confirm }} /> : null}
      {props.onUnsure && !chosen ? (
        <SecondaryButton
          testID="type-unsure"
          label={t('doctype.pick.unsure')}
          onPress={props.onUnsure}
        />
      ) : null}
      <LinkButton testID="type-close" label={t('doctype.pick.close')} onPress={props.onClose} />
    </>
  );
}

/**
 * The picker of document types (TX21), the same for a person and a firm: search, recognised, recently used, the groups,
 * and what the app does with the chosen one before anything is saved. Mounted only while open, so it starts afresh.
 */
export function TypeSheet(props: Readonly<TypeSheetProps>) {
  const { t } = useI18n();
  return (
    <BottomSheet
      visible={props.visible}
      testID="type-sheet"
      label={t('doctype.pick.title')}
      closeLabel={t('doctype.pick.close')}
      onClose={props.onClose}
    >
      {props.visible ? <SheetBody props={props} /> : null}
    </BottomSheet>
  );
}
