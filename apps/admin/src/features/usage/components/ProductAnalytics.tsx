import { type UsageSummaryWithAnalytics } from '../api/usageApi';
import { useSummary } from '../hooks/useUsageData';
import {
  ANALYTICS_PERIODS,
  SUMMARY_FAILED,
  type PeriodAnalytics,
  TOP_ROUTES_PERIOD,
  analyticsView,
  routeLabel,
} from '../model/analytics';
import { formatNumber } from '../model/usage';
import { StateNote } from './StateNote';

/** OP03: page views, visitors and top pages from the self-hosted Umami, or why they are missing. Counts only. */
export function ProductAnalytics() {
  const state = useSummary();
  return (
    <div className="card" data-testid="product-analytics">
      <h2>Product analytics</h2>
      <p className="muted">
        Cookieless page views by route template. Nothing here identifies a person.
      </p>
      {state.status === 'ready' ? <Body summary={state.data} /> : null}
      {state.status === 'loading' ? <StateNote state={state} /> : null}
      {state.status === 'failed' ? (
        // the range above shows its own error; this panel only says what it lacks, without a second alert
        <p className="muted" data-testid="analytics-unavailable">
          {SUMMARY_FAILED}
        </p>
      ) : null}
    </div>
  );
}

function Body({ summary }: { summary: UsageSummaryWithAnalytics }) {
  const view = analyticsView(summary.analytics);
  if (view.kind === 'unavailable') {
    return (
      <p className="muted" data-testid="analytics-unavailable">
        {view.message}
      </p>
    );
  }
  return (
    <>
      <Totals periods={view.periods} />
      <TopRoutes period={view.periods[TOP_ROUTES_PERIOD]} />
    </>
  );
}

function Totals({ periods }: { periods: Record<string, PeriodAnalytics> }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            {ANALYTICS_PERIODS.map((p) => (
              <th scope="col" key={p.id}>
                {p.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr data-testid="analytics-pageviews">
            <th scope="row">Page views</th>
            {ANALYTICS_PERIODS.map((p) => (
              <td key={p.id}>{formatNumber(periods[p.id]?.pageviews ?? 0)}</td>
            ))}
          </tr>
          <tr data-testid="analytics-visitors">
            <th scope="row">Visitors (estimate)</th>
            {ANALYTICS_PERIODS.map((p) => (
              <td key={p.id}>{formatNumber(periods[p.id]?.visitors ?? 0)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function TopRoutes({ period }: { period: PeriodAnalytics | undefined }) {
  const rows = period?.topRoutes ?? [];
  return (
    <>
      <h3>Top pages, last 30 days</h3>
      {rows.length === 0 ? (
        <p className="muted">No page views in this period.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Page (route template)</th>
                <th scope="col">Views</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.route} data-testid={`route-${r.route}`}>
                  <th scope="row">{routeLabel(r.route)}</th>
                  <td>{formatNumber(r.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
