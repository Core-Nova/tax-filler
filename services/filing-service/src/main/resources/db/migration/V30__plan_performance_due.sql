-- V40 (flag billing.plan_performance, off by default): a return moved to `prepared` is to be told to billing-service,
-- which marks the paid plans that cover it performed in full (ЗЗП чл. 57, т. 1 [verify]). One row per case, written in
-- the transaction of the move (a rollback leaves none) and sent after it commits by PlanPerformanceSender, which retries
-- with backoff until billing answers; preparing the same case again resets the row (billing keeps the first mark).
-- Ids, the tax year, the country and times only; the row goes with the case. Expand only: a new table.
create table plan_performance_due (
    case_id         uuid        primary key references tax_case (id) on delete cascade,
    account_id      uuid        not null,
    tax_year        integer     not null,
    country         text        not null check (country ~ '^[A-Z]{2}$'),
    prepared_at     timestamptz not null,
    attempts        integer     not null default 0,
    next_attempt_at timestamptz not null,
    -- set once billing answered (sent, not_taken) or the sender gave up (gave_up); the code says which, never data
    done_at         timestamptz,
    outcome         text check (outcome is null or outcome in ('sent', 'not_taken', 'gave_up')),
    constraint plan_performance_due_done_whole check ((done_at is null) = (outcome is null))
);

create index plan_performance_due_open on plan_performance_due (next_attempt_at) where done_at is null;
