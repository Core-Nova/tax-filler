-- billing-service (V40, flag billing.withdrawal): the staff list of refunds waiting to be paid back by hand, across
-- accounts. Expand only: one read-only policy and one partial index.
--
-- plan_purchase keeps its forced row-level security on holder_id (app.firm_id). The staff list runs with no account
-- bound and app.refund_queue = 'on' for that transaction only (as the overdue and direct-debit sweeps do): the policy
-- below lets it read the withdrawn purchases whose refund is still waiting (owed, failed, or a V7 row with a refund and
-- no status) and nothing else; it never writes. Recording a refund paid binds the account as before.

create policy plan_purchase_refund_queue on plan_purchase for select
    using (
        status = 'withdrawn'
        and refund_amount > 0
        and (refund_status is null or refund_status in ('owed','failed'))
        and current_setting('app.refund_queue', true) = 'on'
    );

-- the oldest withdrawal first, the order the list is read in
create index plan_purchase_refund_waiting on plan_purchase (withdrawn_at, id)
    where status = 'withdrawn' and refund_amount > 0 and (refund_status is null or refund_status in ('owed','failed'));
