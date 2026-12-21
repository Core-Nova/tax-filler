-- billing-service (V31, flag billing.withdrawal): the plan's terms version a purchase was made under, full performance
-- (after which an early start ends the right of withdrawal, ЗЗП чл. 57, т. 1 [verify]) and paying the refund back.
-- Expand only: new nullable columns and constraints every existing row satisfies. A V7 row keeps nulls: the code reads
-- a withdrawn row with a refund above 0 and no refund_status as `owed` (nothing paid it back before V8).
--
-- Never a name, an address, a card or an account number: refund_reference is the payment's reference (letters, digits
-- and . - _), performed_by and refund_settled_by the calling client or person, for the audit trail.

alter table plan_purchase
    add column terms_version     text check (terms_version is null or terms_version ~ '^[A-Za-z0-9][A-Za-z0-9.-]{0,31}$'),
    add column performed_at      timestamptz,
    add column performed_by      text,
    add column refund_status     text check (refund_status is null or refund_status in ('owed','paid','failed')),
    add column refund_paid_at    timestamptz,
    add column refund_reference  text check (refund_reference is null or refund_reference ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$'),
    add column refund_settled_by text;

alter table plan_purchase
    -- marked performed together with who marked it
    add constraint plan_purchase_performed_whole check ((performed_at is null) = (performed_by is null)),
    -- a refund status only on a withdrawal with something to pay back
    add constraint plan_purchase_refund_status_due check (refund_status is null or coalesce(refund_amount, 0) > 0),
    -- paid: when, by whom and (optionally) under which reference; otherwise none of them
    add constraint plan_purchase_refund_paid_whole check (
        (refund_paid_at is not null) = (refund_status is not distinct from 'paid')
        and (refund_paid_at is null) = (refund_settled_by is null)
        and (refund_reference is null or refund_paid_at is not null)
    );
