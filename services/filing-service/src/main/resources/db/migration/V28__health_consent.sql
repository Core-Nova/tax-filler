-- V13: the newest `health_data` consent decision filing-service knows of each account, from identity-service's
-- `user.consent_decided` events (durable `filing-consent-decided`). With the flag consent.health_data on, a taxpayer's
-- own cases use and accept disability answers and details only while this row says `given`; a `withdrawn` decision
-- deletes them. One row per account: an older event (out of order) never overwrites a newer decision.
--   taxpayer_id  the account (the token `sub`, also tax_case.taxpayer_id)
--   decision     given | withdrawn
--   version      the version of the consent text decided on
--   decided_at   when the person decided (the event's occurredAt)
-- Ids and codes only. Erased with the account (user.deleted). Expand only: an older build ignores the table.

create table health_consent (
    taxpayer_id uuid primary key,
    decision    text not null check (decision in ('given', 'withdrawn')),
    version     text not null,
    decided_at  timestamptz not null,
    recorded_at timestamptz not null default now()
);
