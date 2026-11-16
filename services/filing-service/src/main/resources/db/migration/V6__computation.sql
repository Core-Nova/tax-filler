-- The result of tax-engine for one version of a case. A result is shown only for the version it was
-- computed from; any change to answers, items or details bumps the version and the next read computes again.
create table computation (
    case_id           uuid not null references tax_case (id) on delete cascade,
    case_version      integer not null,
    rule_pack_version text not null,
    result            jsonb not null,
    computed_at       timestamptz not null default now(),
    primary key (case_id, case_version)
);
