import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLoad } from '../../../../api/query/useLoad';
import { LinkButton, Text } from '../../../../components/ui';
import { formatDate, sofiaDay } from '../../../../i18n/dates';
import { useCopy } from '../../../../i18n/useCopy';
import { useI18n } from '../../../../providers';
import { space } from '../../../../theme/tokens';
import { StatusChip } from '../../../records/components/PanelParts';
import { Section } from '../../components/FileParts';
import { ChipButton, LoadGate } from '../../components/FirmParts';
import { Fact, Remark } from '../../accounting/components/Parts';
import { fire } from '../../accounting/hooks/useCalls';
import { plainAmount } from '../../accounting/model/amounts';
import { useAmounts } from '../hooks/useAmounts';
import { useBookCalls, useBooksApi } from '../hooks/useBooks';
import { useStableKey } from '../hooks/useStableKey';
import { planYears } from '../model/assetDraft';
import { typedDay } from '../model/entryDraft';
import type { AssetPlans, FixedAsset, Skipped } from '../model/types';
import type { Books } from '../model/workspace';
import { BookNoticeLine, NoteLines } from './BookParts';
import { BookTable } from './BookTable';
import { DatedAction } from './DatedAction';

/** Both plans year by year in one table, so the difference is seen without turning a page. */
function PlanTable({ plans }: Readonly<{ plans: AssetPlans }>) {
  const copyOf = useCopy();
  const { plain } = useAmounts();
  const rows = planYears(plans.accounting, plans.tax);
  if (rows.length === 0) {
    return <Text testID="books-plan-none">{copyOf('firm.books.asset.noPlan')}</Text>;
  }
  const accounting = copyOf('firm.books.asset.plan.accounting');
  const tax = copyOf('firm.books.asset.plan.tax');
  return (
    <BookTable
      testID="books-plans"
      label={copyOf('firm.books.asset.plans')}
      columns={[
        { key: 'year', label: copyOf('firm.books.asset.plan.year'), width: 80 },
        {
          key: 'accounting',
          label: copyOf('firm.books.asset.plan.amount', { plan: accounting }),
          width: 170,
          right: true,
        },
        {
          key: 'accountingLeft',
          label: copyOf('firm.books.asset.plan.left', { plan: accounting }),
          width: 170,
          right: true,
        },
        {
          key: 'tax',
          label: copyOf('firm.books.asset.plan.amount', { plan: tax }),
          width: 170,
          right: true,
        },
        {
          key: 'taxLeft',
          label: copyOf('firm.books.asset.plan.left', { plan: tax }),
          width: 170,
          right: true,
        },
        { key: 'cap', label: copyOf('firm.books.asset.plan.note'), width: 220 },
      ]}
      rows={rows.map(({ year, accounting: own, tax: byTax }) => ({
        key: String(year),
        cells: {
          year: String(year),
          accounting: own ? plain(own.amount) : '',
          accountingLeft: own ? plain(own.left) : '',
          tax: byTax ? plain(byTax.amount) : '',
          taxLeft: byTax ? plain(byTax.left) : '',
          cap: byTax?.aboveCap ? copyOf('firm.books.asset.aboveCap') : '',
        },
      }))}
    />
  );
}

function Plans({ plans }: Readonly<{ plans: AssetPlans }>) {
  const copyOf = useCopy();
  const { lang } = useI18n();
  return (
    <View style={{ gap: space.sm }}>
      <Fact label={copyOf('firm.books.asset.monthly')} value={plainAmount(plans.monthly, lang)} />
      <Fact label={copyOf('firm.books.asset.booked')} value={plainAmount(plans.booked, lang)} />
      <Fact
        testID="books-asset-carrying"
        label={copyOf('firm.books.asset.carrying')}
        value={plainAmount(plans.carrying, lang)}
      />
      <PlanTable plans={plans} />
      {plans.notChecked.length > 0 ? (
        <Remark tone="warning" testID="books-plans-unchecked">
          <Text variant="label">{copyOf('firm.books.notChecked')}</Text>
          <NoteLines notes={plans.notChecked} testID="books-plans-unchecked-notes" />
        </Remark>
      ) : null}
    </View>
  );
}

function AssetActions({
  books,
  asset,
  onEdit,
}: Readonly<{ books: Books; asset: FixedAsset; onEdit: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const calls = useBookCalls();
  const keyOf = useStableKey();
  const [skipped, setSkipped] = useState<Skipped[]>([]);
  const { run } = calls;
  const { changed, entityId, go } = books;
  const dispose = useCallback(
    async (disposedOn: string, reason: string) => {
      if (await run(() => api.move('assets', asset, 'disposed', { disposedOn, reason }))) changed();
    },
    [run, api, asset, changed],
  );
  const propose = useCallback(async () => {
    const request = { source: 'asset_disposal' as const, refs: [asset.id] };
    const key = keyOf({ request, stamp: books.stamp });
    const done = await run(() => api.propose(entityId, request, key));
    if (!done) return;
    setSkipped(done.value.skipped);
    if (done.value.entries.length > 0) {
      changed();
      go('post');
    }
  }, [run, api, asset.id, books.stamp, entityId, keyOf, changed, go]);
  return (
    <View style={{ gap: space.sm }}>
      {asset.status.key === 'active' ? (
        <>
          <View style={{ flexDirection: 'row' }}>
            <ChipButton
              testID="books-asset-change"
              label={copyOf('firm.books.asset.edit')}
              disabled={calls.busy}
              onPress={onEdit}
            />
          </View>
          <DatedAction
            id="books-asset-dispose"
            text="firm.books.asset.dispose"
            start={typedDay(sofiaDay(new Date()))}
            busy={calls.busy}
            onConfirm={(reason, day) => {
              if (day) fire(dispose(day, reason));
            }}
          />
        </>
      ) : (
        <View style={{ flexDirection: 'row' }}>
          <ChipButton
            testID="books-asset-propose"
            label={copyOf('firm.books.asset.propose')}
            disabled={calls.busy}
            onPress={() => {
              fire(propose());
            }}
          />
        </View>
      )}
      {skipped.map(({ ref, reason }) => (
        <Text key={ref} testID="books-asset-skipped">
          {reason.text[lang]}
        </Text>
      ))}
      <BookNoticeLine notice={calls.notice} onReload={changed} testID="books-asset-notice" />
    </View>
  );
}

/** One fixed asset: what it is, both plans side by side, and taking it out of use. */
export function AssetPage({
  books,
  asset,
  onEdit,
  onBack,
}: Readonly<{ books: Books; asset: FixedAsset; onEdit: () => void; onBack: () => void }>) {
  const api = useBooksApi();
  const copyOf = useCopy();
  const { lang } = useI18n();
  const { data } = asset;
  const plans = useLoad(
    () => api.plans(asset.id),
    `${lang}:${asset.id}:${String(asset.version)}:${String(books.stamp)}`,
  );
  return (
    <View style={{ gap: space.md }}>
      <LinkButton
        align="flex-start"
        testID="books-asset-back"
        label={copyOf('firm.books.assets.back')}
        onPress={onBack}
      />
      <Section id="books-asset" title={`${data.inventoryNumber} ${data.name}`}>
        <StatusChip status={asset.status} />
        <Fact
          label={copyOf('firm.books.asset.acquiredOn')}
          value={formatDate(data.acquiredOn, lang)}
        />
        <Fact label={copyOf('firm.books.asset.cost')} value={plainAmount(data.cost, lang)} />
        {data.disposal ? (
          <Fact
            testID="books-asset-disposal"
            label={copyOf('firm.books.asset.disposed')}
            value={`${formatDate(data.disposal.on, lang)}, ${data.disposal.reason}`}
          />
        ) : null}
        <LoadGate load={plans.state} onRetry={plans.reload}>
          {(value) => <Plans plans={value} />}
        </LoadGate>
        {books.writable ? <AssetActions books={books} asset={asset} onEdit={onEdit} /> : null}
      </Section>
    </View>
  );
}
