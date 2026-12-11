-- Owner decision (2026-12-11): firm events carry ids, codes and dates only, never amounts. insights-service keeps no
-- invoice amounts: the revenue and aging reports read totals from billing-service over HTTP when a report is built.
-- contract: V2 added total and currency one slice ago and nothing outside this service ever read them (rebuildable read model).
alter table invoice_fact drop column total;
-- contract: same decision as the line above.
alter table invoice_fact drop column currency;
