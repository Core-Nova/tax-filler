-- billing-service (OP14): a payment attempt may wait for the customer's extra step at the payment provider (3-D Secure
-- and the like): status requires_action with the provider's page (action_url, a provider URL, never card data); a step
-- that is not finished fails the attempt with authentication_failed. Such an attempt is open, so a second charge of the
-- same invoice still waits for it.

alter table payment_attempt drop constraint payment_attempt_status_check;
alter table payment_attempt add constraint payment_attempt_status_check
    check (status in ('scheduled','pending','requires_action','succeeded','failed','cancelled'));

alter table payment_attempt drop constraint payment_attempt_failure_reason_check;
alter table payment_attempt add constraint payment_attempt_failure_reason_check
    check (failure_reason is null or failure_reason in
        ('card_declined','insufficient_funds','expired_method','mandate_revoked','authentication_failed',
         'provider_unavailable','method_removed','other'));

alter table payment_attempt add column action_url text check (action_url is null or length(action_url) <= 500);
alter table payment_attempt add constraint payment_attempt_action_while_waiting
    check (action_url is null or status = 'requires_action');

drop index payment_attempt_open;
create unique index payment_attempt_open on payment_attempt (firm_id, invoice_id)
    where status in ('scheduled','pending','requires_action');
