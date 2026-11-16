-- What document-service read from an uploaded document. A proposal is never case data: it becomes
-- items only when the user confirms it.
create table proposal (
    document_id           uuid primary key,
    case_id               uuid not null references tax_case (id) on delete cascade,
    doc_type              text,
    fields                jsonb not null default '[]'::jsonb,
    template_set_version  text,
    reason                text,
    received_at           timestamptz not null default now(),
    status                text not null default 'pending'
                          check (status in ('pending', 'confirmed', 'discarded', 'failed'))
);

create index proposal_case on proposal (case_id);

-- Confirmed or typed values. source is the document id they were read from, or 'typed'.
create table item (
    id            uuid primary key,
    case_id       uuid not null references tax_case (id) on delete cascade,
    document_id   uuid not null,
    doc_type      text not null,
    field_key     text not null,
    value         jsonb not null,
    source        text not null,
    confirmed_by  uuid not null,
    confirmed_at  timestamptz not null default now(),
    unique (case_id, document_id, field_key)
);

-- Events already handled, so a redelivered message does nothing (libs/messaging).
create table processed_event (
    id            text primary key,
    processed_at  timestamptz not null default now()
);
