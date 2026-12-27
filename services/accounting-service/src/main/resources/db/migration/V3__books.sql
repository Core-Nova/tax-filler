-- accounting-service (TX24): the double-entry books of a firm's client companies, behind `firm.bookkeeping`: the chart of
-- accounts, journal entries with their lines, the firm's own posting rules, bank movements with what they settled, fixed
-- assets, and the months and years of the books with what they were closed with. Same pattern as V1 and V2: every table is
-- firm-owned with forced row-level security. Days and months are ISO text, so they compare like dates.
--
-- Who paid and from which account (bank movements) is sealed in sealed_content; partners of journal lines stay plain under
-- row-level security, as the partners of the VAT ledgers do. No amount or partner goes into history, events or logs.

-- One account of a company's own chart (ЗСч чл. 11: the manager approves it).
create table book_account (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    code       text not null generated always as (data ->> 'code') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','closed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, code)
);
create index book_account_client on book_account (firm_id, client_id);

-- A journal entry without its lines. A posted one has its number in the year and never changes (journal_entry_guard).
create table journal_entry (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    entry_date text not null generated always as (data ->> 'entryDate') stored,
    year       integer not null generated always as ((left(data ->> 'entryDate', 4))::integer) stored,
    number     integer generated always as ((data ->> 'number')::integer) stored,
    source     text not null generated always as (data ->> 'source') stored
        check (source in ('manual','import','vat_entry','payroll_run','bank','depreciation','asset_disposal','year_close')),
    source_ref text generated always as (data -> 'origin' ->> 'ref') stored,
    currency   text not null generated always as (data ->> 'currency') stored,
    reversal_of uuid generated always as ((data ->> 'reversalOf')::uuid) stored references journal_entry (id),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','posted')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    check ((status = 'posted') = (number is not null))
);
create index journal_entry_client on journal_entry (firm_id, client_id);
create index journal_entry_day on journal_entry (firm_id, entity_id, entry_date);
create index journal_entry_source on journal_entry (firm_id, entity_id, source, source_ref) where source_ref is not null;
create unique index journal_entry_number on journal_entry (firm_id, entity_id, year, number) where number is not null;
create unique index journal_entry_reversal on journal_entry (firm_id, reversal_of) where reversal_of is not null;

-- The lines of an entry, each on one side of one account. partner_key is the normalised form partners are compared by.
create table journal_line (
    firm_id         uuid not null,
    entity_id       uuid not null,
    entry_id        uuid not null references journal_entry (id) on delete cascade,
    line_no         integer not null check (line_no >= 1),
    account_id      uuid not null references book_account (id),
    debit           numeric(18, 2) not null check (debit >= 0),
    credit          numeric(18, 2) not null check (credit >= 0),
    partner_id      text,
    partner_name    text,
    partner_key     text not null,
    due_on          text,
    note            text,
    currency        text,
    currency_amount numeric(18, 2),
    primary key (entry_id, line_no),
    check ((debit = 0) <> (credit = 0))
);
create index journal_line_account on journal_line (firm_id, account_id);
create index journal_line_partner on journal_line (firm_id, entity_id, partner_key);

-- What one line settles of another: a payment of an invoice, or an entry and the one that took it back. A line is open for
-- its amount less what stands here on either side.
create table item_settlement (
    id            uuid primary key,
    firm_id       uuid not null,
    entity_id     uuid not null,
    item_entry    uuid not null,
    item_line     integer not null,
    counter_entry uuid not null,
    counter_line  integer not null,
    amount        numeric(18, 2) not null check (amount > 0),
    created_at    timestamptz not null,
    foreign key (item_entry, item_line) references journal_line (entry_id, line_no) on delete cascade,
    foreign key (counter_entry, counter_line) references journal_line (entry_id, line_no) on delete cascade
);
create index item_settlement_item on item_settlement (firm_id, item_entry, item_line);
create index item_settlement_counter on item_settlement (firm_id, counter_entry, counter_line);

-- A posting rule as one company wants it: other accounts for its lines (line key -> account number), or switched off.
create table posting_rule_override (
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    rule       text not null,
    version    integer not null check (version >= 1),
    enabled    boolean not null,
    accounts   jsonb not null,
    updated_at timestamptz not null,
    updated_by text not null,
    primary key (firm_id, entity_id, rule)
);

-- One movement of a bank statement a caller passed in. The counterparty and the reference are sealed (type bank_movement).
create table bank_movement (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    statement_id uuid not null generated always as ((data ->> 'statementId')::uuid) stored,
    position   integer not null generated always as ((data ->> 'position')::integer) stored,
    booked_on  text not null generated always as (data ->> 'bookingDate') stored,
    account_id uuid not null generated always as ((data ->> 'accountId')::uuid) stored references book_account (id),
    entry_key  text generated always as (data ->> 'entryKey') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','partly','matched','ignored')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, statement_id, position)
);
create index bank_movement_client on bank_movement (firm_id, client_id);
create index bank_movement_day on bank_movement (firm_id, entity_id, booked_on);
create index bank_movement_key on bank_movement (firm_id, entity_id, entry_key) where entry_key is not null;

-- What a person accepted for a movement: the entry made of it and how much of the movement it covers.
create table bank_match (
    id          uuid primary key,
    firm_id     uuid not null,
    entity_id   uuid not null,
    movement_id uuid not null references bank_movement (id),
    entry_id    uuid not null references journal_entry (id),
    amount      numeric(18, 2) not null check (amount > 0),
    score       integer check (score between 0 and 100),
    reasons     text[] not null default '{}',
    matched_by  text not null,
    matched_at  timestamptz not null
);
create index bank_match_movement on bank_match (firm_id, movement_id);
create index bank_match_entry on bank_match (firm_id, entry_id);

-- A fixed asset with its accounting plan and, apart from it, its tax plan.
create table fixed_asset (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    inventory_number text not null generated always as (data ->> 'inventoryNumber') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','disposed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, inventory_number)
);
create index fixed_asset_client on fixed_asset (firm_id, client_id);

-- How much depreciation of an asset an entry holds, up to and including a month.
create table asset_depreciation (
    firm_id   uuid not null,
    entity_id uuid not null,
    asset_id  uuid not null references fixed_asset (id),
    entry_id  uuid not null references journal_entry (id) on delete cascade,
    month     text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    amount    numeric(18, 2) not null,
    primary key (asset_id, entry_id)
);
create index asset_depreciation_entry on asset_depreciation (firm_id, entry_id);

-- A month of the books, like vat_period.
create table book_month (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    period     text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','checked','approved','closed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, period)
);
create index book_month_client on book_month (firm_id, client_id);

-- A year of the books; its period is the last month of the year.
create table book_year (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    period     text not null check (period ~ '^[0-9]{4}-12$'),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','checked','approved','closed','filed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, period)
);
create index book_year_client on book_year (firm_id, client_id);

-- What a month or a year was closed with: the trial balance and a checksum over it. One row per close, never changed.
create table book_snapshot (
    id         uuid primary key,
    firm_id    uuid not null,
    entity_id  uuid not null,
    record_id  uuid not null,
    revision   integer not null check (revision >= 1),
    currency   text not null,
    result     jsonb not null,
    checksum   text not null,
    closed_at  timestamptz not null,
    closed_by  text not null,
    unique (firm_id, record_id, revision)
);

-- A posted entry and its lines never change and are never deleted; only an erasure after the retention removes them
-- (app.erasure, transaction-local). An entry starts as a draft and is posted only when its lines balance.
create function journal_entry_guard() returns trigger language plpgsql as $$
begin
    if tg_op = 'INSERT' then
        if new.status <> 'draft' then
            raise exception 'a journal entry starts as a draft';
        end if;
        return new;
    end if;
    if old.status = 'posted' and not (tg_op = 'DELETE' and coalesce(current_setting('app.erasure', true), '') = 'on') then
        raise exception 'a posted journal entry never changes';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    if new.status = 'posted' and not exists (
        select 1 from journal_line where entry_id = new.id having count(*) >= 2 and sum(debit) = sum(credit)
    ) then
        raise exception 'a journal entry is posted only when it balances';
    end if;
    return new;
end $$;
create trigger journal_entry_guard before insert or update or delete on journal_entry
    for each row execute function journal_entry_guard();

create function journal_line_guard() returns trigger language plpgsql as $$
begin
    if exists (select 1 from journal_entry where id in (new.entry_id, old.entry_id) and status = 'posted')
        and coalesce(current_setting('app.erasure', true), '') <> 'on' then
        raise exception 'the lines of a posted journal entry never change';
    end if;
    return coalesce(new, old);
end $$;
create trigger journal_line_guard before insert or update or delete on journal_line
    for each row execute function journal_line_guard();

-- RecordsSchema.rowLevelSecurity for every firm-owned table.
alter table book_account enable row level security;
alter table book_account force row level security;
create policy book_account_firm on book_account
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table journal_entry enable row level security;
alter table journal_entry force row level security;
create policy journal_entry_firm on journal_entry
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table journal_line enable row level security;
alter table journal_line force row level security;
create policy journal_line_firm on journal_line
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table item_settlement enable row level security;
alter table item_settlement force row level security;
create policy item_settlement_firm on item_settlement
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table posting_rule_override enable row level security;
alter table posting_rule_override force row level security;
create policy posting_rule_override_firm on posting_rule_override
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table bank_movement enable row level security;
alter table bank_movement force row level security;
create policy bank_movement_firm on bank_movement
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table bank_match enable row level security;
alter table bank_match force row level security;
create policy bank_match_firm on bank_match
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table fixed_asset enable row level security;
alter table fixed_asset force row level security;
create policy fixed_asset_firm on fixed_asset
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table asset_depreciation enable row level security;
alter table asset_depreciation force row level security;
create policy asset_depreciation_firm on asset_depreciation
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table book_month enable row level security;
alter table book_month force row level security;
create policy book_month_firm on book_month
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table book_year enable row level security;
alter table book_year force row level security;
create policy book_year_firm on book_year
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table book_snapshot enable row level security;
alter table book_snapshot force row level security;
create policy book_snapshot_firm on book_snapshot
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
