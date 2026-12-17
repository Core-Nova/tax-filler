-- CY07: the pack registry. One row per pack version of a jurisdiction (country, tax year). No personal or tax data:
-- the subjects are staff account ids, the rest is rule pack metadata.
--
-- status    draft (registered, not served), open (served; new cases may start), closed (served for existing cases,
--           late returns and reprints; no new case), retired (withdrawn, never served again)
-- source    image: the pack built into this image (rulepacks/<country>/<year>/ on the class path), registered at start;
--           bundle: a bundle in the object store (an uploaded zip, or a released history/<version>/ snapshot)
-- opens_at  open from (null: at once); closes_at: open until (null: no end); an open pack past closes_at is closed
create table jurisdiction_pack (
    id                uuid primary key,
    country           char(2) not null check (country ~ '^[A-Z]{2}$'),
    tax_year          integer not null check (tax_year between 2000 and 2100),
    pack_version      text not null check (length(pack_version) between 1 and 40),
    checksum          char(64) not null check (checksum ~ '^[0-9a-f]{64}$'),
    status            text not null check (status in ('draft', 'open', 'closed', 'retired')),
    opens_at          timestamptz,
    closes_at         timestamptz,
    source            text not null check (source in ('image', 'bundle')),
    bundle_key        text not null,
    created_at        timestamptz not null,
    status_changed_at timestamptz not null,
    published_by      text,
    published_at      timestamptz,
    approved_by       text,
    approved_at       timestamptz,
    unique (country, tax_year, pack_version),
    check (opens_at is null or closes_at is null or closes_at > opens_at)
);

-- A requested change of a pack's status (publish = draft to open). Takes effect only when a second admin approves it;
-- the requester may withdraw it (rejected by the requester). At most one pending change per pack.
create table pack_change (
    id           uuid primary key,
    pack_id      uuid not null references jurisdiction_pack (id),
    kind         text not null check (kind in ('publish', 'status')),
    from_status  text not null check (from_status in ('draft', 'open', 'closed', 'retired')),
    to_status    text not null check (to_status in ('draft', 'open', 'closed', 'retired')),
    opens_at     timestamptz,
    closes_at    timestamptz,
    requested_by text not null,
    requested_at timestamptz not null,
    state        text not null check (state in ('pending', 'approved', 'rejected')),
    decided_by   text,
    decided_at   timestamptz,
    check (state <> 'approved' or decided_by <> requested_by),
    check ((state = 'pending') = (decided_by is null))
);
create unique index pack_change_one_pending on pack_change (pack_id) where state = 'pending';
create index pack_change_by_pack on pack_change (pack_id, requested_at desc);

-- The transactional outbox (libs/messaging JdbcOutboxStore): the access decision records (audit.decision.v1) of the
-- staff endpoints, published by the relay to the AUDIT stream.
create table outbox_event (
    id              uuid primary key,
    subject         text not null,
    payload         jsonb not null,
    created_at      timestamptz not null default now(),
    published_at    timestamptz,
    attempts        integer not null default 0,
    next_attempt_at timestamptz not null default now()
);
create index outbox_event_due on outbox_event (next_attempt_at) where published_at is null;
