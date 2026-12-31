-- practice-service (V45, flag portal.journey): a client's online approval of the full text of a power of attorney. The
-- row keeps the text itself, in both languages, as it was shown: content_hash is the SHA-256 of the Bulgarian text, an
-- empty line and the English text. facts_hash covers the record's fields the text was made from, to tell whether the
-- power still says what was approved. An approval is evidence, not a signature before an authority [verify]. A power
-- withdrawn and prepared again gets a new row. poa_acceptance (V10) stays: approvals from before the full text was shown.
-- No cascade from poa: a power with an approval is not deleted (the service refuses it first).
create table poa_approval (
    id           uuid primary key,
    firm_id      uuid not null,
    poa_id       uuid not null references poa (id),
    signer_id    text not null,
    signer_name  text not null check (length(signer_name) between 2 and 120),
    text_version text not null check (length(text_version) between 1 and 32),
    text_bg      text not null check (length(text_bg) > 0),
    text_en      text not null check (length(text_en) > 0),
    content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
    facts_hash   text not null check (facts_hash ~ '^[0-9a-f]{64}$'),
    ip_hash      text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
    approved_at  timestamptz not null
);
create index poa_approval_poa on poa_approval (poa_id, approved_at desc);

alter table poa_approval enable row level security;
alter table poa_approval force row level security;
create policy poa_approval_firm on poa_approval
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- What was approved never changes, whoever asks; also used by later evidence tables.
create function evidence_unchangeable() returns trigger language plpgsql as $$
begin
    raise exception 'evidence rows are never changed' using errcode = 'restrict_violation';
end;
$$;
create trigger poa_approval_unchangeable before update on poa_approval
    for each row execute function evidence_unchangeable();
