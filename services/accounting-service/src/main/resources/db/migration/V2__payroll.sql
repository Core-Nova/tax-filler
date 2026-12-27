-- accounting-service (TX12): payroll of a firm's client employers. The people who work for them, their contracts with dated
-- terms, absences and civil payments, and the payroll months with what they were closed with. Same pattern as V1: every
-- table is firm-owned with forced row-level security.
--
-- Personal data, why it is here and how it is kept: SKILL.md, "Payroll". What the month is not computed from is not
-- stored (no address, no bank account, no diagnosis). Identifiers, health and pension facts, the kinds of absence, notes,
-- what is entered per person and every computed result (payslips, declarations) are sealed in sealed_content with the
-- service's field key (AES-256-GCM); the tables hold only what lists and the locks of the months need.

-- The sealed fields of records, one JSON per record; the key id says which field key opens it.
create table sealed_content (
    firm_id     uuid not null,
    record_type text not null,
    record_id   uuid not null,
    key_id      text not null,
    payload     text not null,
    primary key (firm_id, record_type, record_id)
);
create index sealed_content_key on sealed_content (key_id);

-- A person who works for a client employer: names and birth group; the rest is sealed (record type payroll_person).
create table payroll_person (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('active','archived')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index payroll_person_entity on payroll_person (firm_id, entity_id);
create index payroll_person_client on payroll_person (firm_id, client_id);

-- An employment contract with its terms by date (`data.terms`). Days are ISO text, so they compare like dates.
create table payroll_contract (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    person_id  uuid not null generated always as ((data ->> 'personId')::uuid) stored references payroll_person (id),
    started_on text not null generated always as (data ->> 'startedOn') stored,
    ended_on   text generated always as (data ->> 'endedOn') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('recorded')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index payroll_contract_entity on payroll_contract (firm_id, entity_id);
create index payroll_contract_client on payroll_contract (firm_id, client_id);
create index payroll_contract_person on payroll_contract (firm_id, person_id);

-- Days not worked under one contract. The kind (which can say that a person was ill) is sealed; no diagnosis anywhere.
create table payroll_absence (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    contract_id uuid not null generated always as ((data ->> 'contractId')::uuid) stored references payroll_contract (id),
    from_on    text not null generated always as (data ->> 'from') stored,
    to_on      text not null generated always as (data ->> 'to') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('recorded')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index payroll_absence_entity on payroll_absence (firm_id, entity_id);
create index payroll_absence_client on payroll_absence (firm_id, client_id);
create index payroll_absence_contract on payroll_absence (firm_id, contract_id);

-- One payment under a civil contract, in the month it was paid.
create table payroll_civil_payment (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    person_id  uuid not null generated always as ((data ->> 'personId')::uuid) stored references payroll_person (id),
    paid_on    text not null generated always as (data ->> 'paidOn') stored,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('recorded')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index payroll_civil_payment_entity on payroll_civil_payment (firm_id, entity_id);
create index payroll_civil_payment_client on payroll_civil_payment (firm_id, client_id);
create index payroll_civil_payment_person on payroll_civil_payment (firm_id, person_id);

-- One payroll month of an employer, like vat_period: who checked, approved, closed and filed, the figures of the month and
-- the totals it was last computed to. The computed payslips and declarations are sealed (record type payroll_run).
create table payroll_run (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    entity_id  uuid not null,
    period     text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
    version    integer not null check (version >= 1),
    status     text not null check (status in ('open','checked','approved','closed','filed')),
    data       jsonb not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    unique (firm_id, entity_id, period)
);
create index payroll_run_entity on payroll_run (firm_id, entity_id);
create index payroll_run_client on payroll_run (firm_id, client_id);

-- What a person entered for one contract in one month (extra pay, deductions, hours); the values are sealed.
create table payroll_run_input (
    id          uuid primary key,
    firm_id     uuid not null,
    run_id      uuid not null references payroll_run (id) on delete cascade,
    contract_id uuid not null references payroll_contract (id) on delete cascade,
    version     integer not null check (version >= 1),
    unique (firm_id, run_id, contract_id)
);

-- What a month was closed with: the pack, the totals and a checksum over the sealed result (record type
-- payroll_snapshot). One row per close, never changed; a reopened month keeps its earlier ones.
create table payroll_snapshot (
    id            uuid primary key,
    firm_id       uuid not null,
    run_id        uuid not null references payroll_run (id) on delete cascade,
    revision      integer not null check (revision >= 1),
    pack_version  text not null,
    pack_checksum text not null,
    currency      text not null,
    totals        jsonb not null,
    checksum      text not null,
    closed_at     timestamptz not null,
    closed_by     text not null,
    unique (firm_id, run_id, revision)
);

-- RecordsSchema.rowLevelSecurity for every firm-owned table.
alter table sealed_content enable row level security;
alter table sealed_content force row level security;
create policy sealed_content_firm on sealed_content
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_person enable row level security;
alter table payroll_person force row level security;
create policy payroll_person_firm on payroll_person
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_contract enable row level security;
alter table payroll_contract force row level security;
create policy payroll_contract_firm on payroll_contract
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_absence enable row level security;
alter table payroll_absence force row level security;
create policy payroll_absence_firm on payroll_absence
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_civil_payment enable row level security;
alter table payroll_civil_payment force row level security;
create policy payroll_civil_payment_firm on payroll_civil_payment
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_run enable row level security;
alter table payroll_run force row level security;
create policy payroll_run_firm on payroll_run
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_run_input enable row level security;
alter table payroll_run_input force row level security;
create policy payroll_run_input_firm on payroll_run_input
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table payroll_snapshot enable row level security;
alter table payroll_snapshot force row level security;
create policy payroll_snapshot_firm on payroll_snapshot
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The re-seal job finds sealed rows not on the active field key, and counts rows per key id, across firms. It may read
-- sealed_content (key id and payload, still sealed) with app.sweep = 'reseal' (transaction-local); every change is made in
-- the row's own firm transaction, so no policy for writing is needed.
create policy sealed_content_reseal on sealed_content for select
    using (current_setting('app.sweep', true) = 'reseal');
