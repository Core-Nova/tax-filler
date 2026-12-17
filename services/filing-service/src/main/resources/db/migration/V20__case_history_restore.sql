-- PV19: history, compare and restore. Expand-only: a new nullable column and a wider check on case_history.kind
-- (existing rows keep their values).
-- actor_role says in what capacity the actor made the change (the token at the time: the owner in person, a delegate
-- acting for the owner, staff under break-glass, or no request at all); never a name. Rows written before PV19 have
-- none and the read model derives owner or delegate from the actor id.
alter table case_history add column actor_role text check (actor_role in ('owner', 'delegate', 'staff', 'system'));

-- version_restored: the answers of an earlier case version were applied again as a new version (subject = that
-- version's number; new = the restored version and how many answers changed, no values).
alter table case_history drop constraint if exists case_history_kind_check;
alter table case_history add constraint case_history_kind_check
    check (kind in ('answer_set', 'answer_cleared', 'answer_obsoleted', 'details_changed', 'document_confirmed',
                    'document_removed', 'status_changed', 'computation_stored', 'document_requested',
                    'document_request_cancelled', 'document_request_item_dismissed', 'version_restored'));
