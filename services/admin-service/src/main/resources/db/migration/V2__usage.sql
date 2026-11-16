-- Usage counters (contracts/events/usage.md): counts only, no user ids, case ids, emails or values.
-- day is the calendar day of the event in Europe/Sofia. tax_year is null for metrics without a year;
-- tax_year_key makes that part of the primary key (a primary key cannot hold an expression).
create table daily_counter (
    day          date    not null,
    metric       text    not null,
    tax_year     integer,
    tax_year_key integer generated always as (coalesce(tax_year, 0)) stored,
    count        bigint  not null,
    primary key (day, metric, tax_year_key)
);

-- Event ids already counted, so a redelivered event counts once. Rows older than 8 days are deleted.
create table processed_event (
    event_id uuid        primary key,
    seen_at  timestamptz not null
);

create index processed_event_seen on processed_event (seen_at);
