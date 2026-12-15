-- N12: documents an accountant (a delegate with filing:prepare) asks the client for. Expand-only: two new tables and a
-- wider check on case_history.kind (existing rows keep their values). Rows go with the case (on delete cascade), so the
-- erasure of a user removes them. The optional note per item is free text that may name people or amounts, so it is
-- sealed with the field cipher like the status note (AES-GCM bound to the case id and the column name `note_enc`).
create table document_request (
    id           uuid primary key,
    case_id      uuid not null references tax_case (id) on delete cascade,
    requested_by uuid not null,
    status       text not null default 'open' check (status in ('open', 'complete', 'cancelled')),
    created_at   timestamptz not null,
    updated_at   timestamptz not null
);

create index document_request_case on document_request (case_id, created_at);

create table document_request_item (
    id                   uuid primary key,
    request_id           uuid not null references document_request (id) on delete cascade,
    position             integer not null check (position >= 0),
    doc_type             text not null,
    note_enc             text,
    note_kid             text,
    status               text not null default 'requested' check (status in ('requested', 'received', 'dismissed')),
    dismiss_reason       text check (dismiss_reason in ('dont_have', 'not_applicable', 'other')),
    received_document_id uuid,
    updated_at           timestamptz not null,
    constraint document_request_item_note_sealed check ((note_enc is null) = (note_kid is null)),
    constraint document_request_item_position unique (request_id, position)
);

create index document_request_item_open on document_request_item (request_id) where status = 'requested';

alter table case_history drop constraint if exists case_history_kind_check;
alter table case_history add constraint case_history_kind_check
    check (kind in ('answer_set', 'answer_cleared', 'answer_obsoleted', 'details_changed', 'document_confirmed',
                    'document_removed', 'status_changed', 'computation_stored', 'document_requested',
                    'document_request_cancelled', 'document_request_item_dismissed'));
