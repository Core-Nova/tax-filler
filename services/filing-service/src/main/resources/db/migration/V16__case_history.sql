-- PV18: the history of every change to a case. One row per change, written in the transaction of the change.
-- Expand-only: a new table, nothing existing is altered. The old and new values are sealed with the field
-- cipher (AES-GCM bound to the case id and the column name), never stored in clear: an answer, the taxpayer's
-- details or a document's values can all carry personal data. The subject (a question key, a document type and
-- id, a status) is a stable key from the rule packs and carries none. Rows go with the case (on delete cascade),
-- so the erasure of a user removes them too.
create table case_history (
    id           uuid primary key,
    case_id      uuid not null references tax_case (id) on delete cascade,
    seq          integer not null check (seq > 0),
    kind         text not null check (kind in ('answer_set', 'answer_cleared', 'answer_obsoleted', 'details_changed', 'document_confirmed',
                                               'document_removed', 'status_changed', 'computation_stored')),
    subject      text,
    actor_id     uuid not null,
    case_version integer,
    occurred_at  timestamptz not null,
    old_enc      text,
    old_kid      text,
    new_enc      text,
    new_kid      text,
    -- the sequence number is per case and gap-free (the writer holds the case row lock); this is the backstop
    constraint case_history_seq unique (case_id, seq),
    constraint case_history_old_sealed check ((old_enc is null) = (old_kid is null)),
    constraint case_history_new_sealed check ((new_enc is null) = (new_kid is null))
);
