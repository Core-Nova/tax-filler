-- A tax case: one taxpayer, one tax year.
create table tax_case (
    id                 uuid primary key,
    taxpayer_id        uuid not null,
    tax_year           integer not null,
    currency           text not null check (currency in ('BGN', 'EUR')),
    status             text not null default 'in_progress'
                       check (status in ('in_progress', 'ready_for_review', 'prepared', 'abandoned')),
    rule_pack_version  text,
    version            integer not null default 0,
    created_at         timestamptz not null default now(),
    updated_at         timestamptz not null default now(),
    unique (taxpayer_id, tax_year),
    -- leva up to 2025, euro from 2026: the currency is a property of the tax year
    check ((tax_year <= 2025 and currency = 'BGN') or (tax_year >= 2026 and currency = 'EUR'))
);

create index tax_case_taxpayer on tax_case (taxpayer_id);

-- What the user said. The key is the stable question key from the rule pack.
create table answer (
    case_id       uuid not null references tax_case (id) on delete cascade,
    question_key  text not null,
    value         jsonb not null,
    answered_by   uuid not null,
    answered_at   timestamptz not null default now(),
    primary key (case_id, question_key)
);
