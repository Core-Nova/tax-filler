-- work-service (AX07, slice B): document requests, meetings, booking slots, NRA letters and client approvals, in the
-- shape of V1's record tables (data is the contract's *Data schema; client_id the client group, null for a slot, which
-- is firm-wide; label what `q` and `sort=name` use). Forced row-level security on firm_id like every firm table.

create table doc_request (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('sent','viewed','partial','complete','cancelled')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index doc_request_firm on doc_request (firm_id, status, created_at desc);

create table meeting (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('scheduled','accepted','done','cancelled')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index meeting_firm on meeting (firm_id, status, created_at desc);

create table slot (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('free','booked')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'place', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index slot_firm on slot (firm_id, status, created_at desc);

create table nra_letter (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('received','drafting','approval','filed','closed')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index nra_letter_firm on nra_letter (firm_id, status, created_at desc);

create table approval (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('sent','approved','query')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'title', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index approval_firm on approval (firm_id, status, created_at desc);

create index doc_request_job on doc_request (firm_id, (data ->> 'jobId'));
create index meeting_start on meeting (firm_id, (data ->> 'start'));
-- One slot per member and start (a second is 409 duplicate).
create unique index slot_member_start on slot (firm_id, (data ->> 'memberId'), (data ->> 'start'));
create index approval_job on approval (firm_id, (data ->> 'jobId'));

alter table doc_request enable row level security;
alter table doc_request force row level security;
create policy doc_request_firm on doc_request
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table meeting enable row level security;
alter table meeting force row level security;
create policy meeting_firm on meeting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table slot enable row level security;
alter table slot force row level security;
create policy slot_firm on slot
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table nra_letter enable row level security;
alter table nra_letter force row level security;
create policy nra_letter_firm on nra_letter
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table approval enable row level security;
alter table approval force row level security;
create policy approval_firm on approval
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
