-- N07: who sent the return to the client and when, and who approved it and when. Expand-only: four nullable columns.
-- prepared_by is the actor (`act.sub`, else `sub`) of the move to awaiting_client_approval; approved_by the `sub` of the
-- client's approval. Both pairs are cleared when the case drops back to in_progress (a data change, or the client's
-- send-back): a change voids the approval (journey 13). Ids and times only, no personal values.
alter table tax_case
    add column prepared_by uuid,
    add column prepared_at timestamptz,
    add column approved_by uuid,
    add column approved_at timestamptz;
