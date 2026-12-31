-- V46 (review L1-15): who accepted the accountant terms and the data processing addendum, for whom, which version, when.
--
-- firm_id      the firm the acceptance binds (both documents, by a partner on its behalf); null when an individual
--              accountant accepted the accountant terms for themselves.
-- accepted_by  the person who accepted. For a firm this stays after the person deletes their account (the account is then an
--              empty record without an address): it is the firm's contract. A person's own acceptances go with the account
--              (AccountErasureRepository.deleteDependents).
-- Append-only: a new acceptance is a new row, the newest row of a document wins; the code has no update. The firm has no
-- cascade on purpose: whoever builds the removal of a firm must decide about its contract first.
-- Expand only: a new table, the previous release ignores it. Firms and profiles made before it have no row, and the
-- service reads that as a missing acceptance.
create table legal_acceptance (
    id          bigint generated always as identity primary key,
    firm_id     uuid references firm (id),
    accepted_by uuid        not null references app_user (id),
    document    text        not null,
    version     text        not null,
    accepted_at timestamptz not null
);

create index legal_acceptance_firm on legal_acceptance (firm_id, document, id) where firm_id is not null;
create index legal_acceptance_person on legal_acceptance (accepted_by, document, id);
