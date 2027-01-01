import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { Field, LinkButton, PrimaryButton, Text } from '../../../../components/ui';
import { sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { Caption, ChoiceRow, Section } from '../../components/FileParts';
import { fire } from '../../accounting/hooks/useCalls';
import { parseDay } from '../../accounting/model/days';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import {
  type AssetDraft,
  type AssetField,
  type AssetProblems,
  EMPTY_ASSET,
  assetBody,
  assetProblems,
  draftOfAsset,
} from '../model/assetDraft';
import type { AssetCategories, FixedAsset } from '../model/types';
import type { Books } from '../model/workspace';
import { AccountField, BookNoticeLine, CheckRow } from './BookParts';

type FormParts = Readonly<{
  books: Books;
  draft: AssetDraft;
  set: (patch: Partial<AssetDraft>) => void;
  problems: AssetProblems;
}>;

const HINTS: Partial<Record<AssetField, string>> = {
  acquiredOn: 'firm.books.day.hint',
  inUseFrom: 'firm.books.day.hint',
  planFrom: 'firm.books.month.hint',
  taxFrom: 'firm.books.month.hint',
  depreciatedBefore: 'firm.books.asset.before.hint',
  taxBefore: 'firm.books.asset.before.hint',
  taxRate: 'firm.books.asset.rate.hint',
};

function Fields({ names, draft, set, problems }: FormParts & Readonly<{ names: AssetField[] }>) {
  const copyOf = useCopy();
  return names.map((name) => {
    const problem = problems[name];
    const hint = HINTS[name];
    return (
      <Field
        key={name}
        testID={`books-asset-${name}`}
        label={copyOf(`firm.books.asset.${name}`)}
        value={draft[name]}
        maxLength={name === 'inventoryNumber' ? 40 : 200}
        onChangeText={(value) => {
          set({ [name]: value });
        }}
        {...(hint ? { hint: copyOf(hint) } : {})}
        {...(problem ? { error: copyOf(`firm.books.wrong.${problem}`) } : {})}
      />
    );
  });
}

function Accounts({ books, draft, set, problems }: FormParts) {
  const copyOf = useCopy();
  return (['assetAccount', 'depreciationAccount', 'expenseAccount'] as const).map((name) => (
    <AccountField
      key={name}
      id={`books-asset-${name}`}
      label={copyOf(`firm.books.asset.${name}`)}
      chart={books.chart}
      value={draft[name]}
      error={problems[name] ? copyOf('firm.books.line.wrong.account') : undefined}
      onChange={(code) => {
        set({ [name]: code });
      }}
    />
  ));
}

/** The category of the tax plan, from the rule pack of the year; typed by hand when the pack has none. */
function TaxCategory(props: FormParts & Readonly<{ categories: AssetCategories | null }>) {
  const { draft, set, problems, categories } = props;
  const copyOf = useCopy();
  const { lang } = useI18n();
  if (!categories?.known) {
    return (
      <>
        <Text variant="caption" testID="books-asset-no-categories">
          {copyOf('firm.books.asset.noCategories')}
        </Text>
        <Fields {...props} names={['taxCategory']} />
      </>
    );
  }
  const chosen = categories.items.find((c) => c.code === draft.taxCategory);
  return (
    <>
      <Caption text={copyOf('firm.books.asset.taxCategory')} />
      <ChoiceRow
        id="books-asset-category"
        choices={categories.items.map((c) => ({
          value: c.code,
          label: `${c.code} – ${c.name[lang]}`,
        }))}
        value={draft.taxCategory}
        onChange={(taxCategory) => {
          set({ taxCategory });
        }}
      />
      {problems.taxCategory ? (
        <Text variant="caption" accessibilityRole="alert">
          {copyOf('firm.books.wrong.required')}
        </Text>
      ) : null}
      {chosen?.percent ? (
        <Text variant="caption" testID="books-asset-cap">
          {copyOf('firm.books.asset.cap', { percent: chosen.percent })}
        </Text>
      ) : null}
      {chosen?.options.map((option) => (
        <Text key={option.code} variant="caption">
          {copyOf('firm.books.asset.capIf', { percent: option.percent, when: option.name[lang] })}
        </Text>
      ))}
    </>
  );
}

function useAssetForm(books: Books, asset: FixedAsset | null, onDone: (id: string) => void) {
  const api = useBooksApi();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const { run } = calls;
  const { chart, entityId, changed } = books;
  const [draft, setDraft] = useState<AssetDraft>(() =>
    asset ? draftOfAsset(asset, chart, lang) : EMPTY_ASSET,
  );
  const [problems, setProblems] = useState<AssetProblems>({});
  const set = useCallback((patch: Partial<AssetDraft>) => {
    setDraft((now) => ({ ...now, ...patch }));
  }, []);
  const save = useCallback(async () => {
    const found = assetProblems(draft, chart);
    setProblems(found);
    if (Object.keys(found).length > 0) return;
    const body = assetBody(draft, chart);
    const done = await run(() =>
      asset
        ? api.edit<FixedAsset>('assets', asset, body)
        : api.addAsset(entityId, body, keyOf(body)),
    );
    if (!done) return;
    changed();
    onDone(done.value.id);
  }, [draft, chart, asset, run, api, entityId, keyOf, changed, onDone]);
  return { draft, set, problems, save, calls };
}

/** A fixed asset, new or changed: what it is, its accounts, and a plan for the accounts and one for tax. */
export function AssetForm({
  books,
  asset,
  onDone,
  onClose,
}: Readonly<{
  books: Books;
  asset: FixedAsset | null;
  onDone: (id: string) => void;
  onClose: () => void;
}>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { draft, set, problems, save, calls } = useAssetForm(books, asset, onDone);
  const year = (parseDay(draft.acquiredOn) ?? sofiaDay(new Date())).slice(0, 4);
  const { state } = useLoad(() => api.categories(year).catch(() => null), year);
  const parts = { books, draft, set, problems };
  return (
    <View>
      <Section
        id="books-asset-form"
        title={copyOf(asset ? 'firm.books.asset.edit' : 'firm.books.asset.new')}
      >
        <Fields {...parts} names={['inventoryNumber', 'name', 'acquiredOn', 'inUseFrom', 'cost']} />
        <Accounts {...parts} />
        <CheckRow
          testID="books-asset-depreciated"
          checked={draft.depreciated}
          label={copyOf('firm.books.asset.depreciated')}
          onPress={() => {
            set({ depreciated: !draft.depreciated });
          }}
        />
        {draft.depreciated ? (
          <Fields {...parts} names={['planFrom', 'planMonths', 'residual']} />
        ) : null}
        <Fields {...parts} names={['depreciatedBefore']} />
        <CheckRow
          testID="books-asset-taxed"
          checked={draft.taxed}
          label={copyOf('firm.books.asset.taxed')}
          onPress={() => {
            set({ taxed: !draft.taxed });
          }}
        />
        {draft.taxed ? (
          <>
            <TaxCategory {...parts} categories={state.status === 'ready' ? state.data : null} />
            <Fields {...parts} names={['taxValue', 'taxRate', 'taxFrom', 'taxBefore']} />
          </>
        ) : null}
        <PrimaryButton
          testID="books-asset-save"
          label={copyOf('firm.books.save')}
          loading={calls.busy}
          onPress={() => {
            fire(save());
          }}
        />
        {Object.keys(problems).length > 0 ? (
          <Text accessibilityRole="alert" testID="books-asset-wrong">
            {copyOf('firm.books.wrong.form')}
          </Text>
        ) : null}
        <BookNoticeLine
          notice={calls.notice}
          onReload={books.changed}
          testID="books-asset-notice"
        />
        <LinkButton
          testID="books-asset-cancel"
          label={copyOf('firm.books.cancel')}
          onPress={onClose}
        />
      </Section>
    </View>
  );
}
