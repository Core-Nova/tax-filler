import { useState } from 'react';
import { type RangeData, useRangeData } from '../hooks/useUsageData';
import { defaultRange, hasActivity, sumDays, toQuery, validateRange } from '../model/usage';
import { DailyChart } from './DailyChart';
import { FunnelChart } from './FunnelChart';
import { ProductAnalytics } from './ProductAnalytics';
import { type RangeDraft, RangeForm } from './RangeForm';
import { ScannerResults } from './ScannerResults';
import { EmptyNote, StateNote } from './StateNote';

export function UsageScreen() {
  const [draft, setDraft] = useState<RangeDraft>(() => ({ ...defaultRange(), taxYear: '' }));
  const error = validateRange(draft.from, draft.to, draft.taxYear);
  const state = useRangeData(error ? null : toQuery(draft.from, draft.to, draft.taxYear));
  return (
    <>
      <h1>Usage</h1>
      <p className="muted">Counts per day. Nothing here identifies a person.</p>
      <RangeForm draft={draft} error={error} onChange={setDraft} />
      <StateNote state={state} />
      {state.status === 'ready' ? <Result data={state.data} /> : null}
      <ProductAnalytics />
    </>
  );
}

function Result({ data }: { data: RangeData }) {
  const totals = sumDays(data.days);
  const funnelTotal = data.steps.reduce((sum, s) => sum + s.count, 0);
  if (!hasActivity(totals) && funnelTotal === 0) return <EmptyNote />;
  return (
    <>
      <div className="card">
        <h2>Funnel</h2>
        <FunnelChart steps={data.steps} />
      </div>
      <div className="card">
        <h2>Per day</h2>
        <DailyChart days={data.days} />
      </div>
      <div className="card">
        <ScannerResults totals={totals} />
      </div>
    </>
  );
}
