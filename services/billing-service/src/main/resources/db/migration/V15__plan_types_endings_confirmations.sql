-- billing-service (V42, flag billing.withdrawal): what kind of plan was bought, ending its contract apart from a
-- withdrawal, the stored confirmation of each purchase, and what is kept of a deleted account. Expand only: new nullable
-- columns and tables, and two checks replaced by wider ones that every existing row satisfies.
--
-- Existing rows keep plan_type null: the code reads them as a plan for a term, whose right of withdrawal ends only with
-- the term; a performed_at mark on such a row stays as it was recorded and no longer ends the right.

alter table plan_purchase
    -- term: performed when the term ends; one_return: when the return of this year and country is prepared
    add column plan_type      text check (plan_type is null or plan_type in ('term','one_return')),
    add column return_year    integer check (return_year is null or return_year between 2000 and 2100),
    add column return_country text check (return_country is null or return_country ~ '^[A-Z]{2}$'),
    -- the contract ended early by the person (or with the deletion of the account); refund_* say what comes back
    add column ended_at       timestamptz,
    add column ended_by       text;

alter table plan_purchase drop constraint plan_purchase_status_check;
alter table plan_purchase add constraint plan_purchase_status_check check (status in ('active','withdrawn','ended'));

alter table plan_purchase drop constraint plan_purchase_withdrawal_whole;
alter table plan_purchase
    -- a withdrawn purchase has its statement, time and actor, an ended one its time and actor; both a refund (maybe 0)
    add constraint plan_purchase_closing_whole check (
        (status = 'withdrawn') = (withdrawn_at is not null)
        and (withdrawn_at is null) = (withdrawal_statement_version is null)
        and (withdrawn_at is null) = (withdrawn_by is null)
        and (status = 'ended') = (ended_at is not null)
        and (ended_at is null) = (ended_by is null)
        and (status = 'active') = (refund_amount is null)
    ),
    add constraint plan_purchase_return_whole check (
        (plan_type is not distinct from 'one_return') = (return_year is not null)
        and (return_year is null) = (return_country is null)
    );

-- the staff list of waiting refunds (V9) also reads ended purchases; read-only, as the policy beside it
create policy plan_purchase_ended_refund_queue on plan_purchase for select
    using (
        status = 'ended'
        and refund_amount > 0
        and refund_status in ('owed','failed')
        and current_setting('app.refund_queue', true) = 'on'
    );

-- The confirmation of the contract (ЗЗП чл. 49, ал. 8 [verify]) as text in both languages, written with the purchase and
-- never updated: the e-mail names it and the person downloads it. Holds the price; no name, address or card of the buyer.
create table plan_confirmation (
    purchase_id uuid primary key references plan_purchase (id),
    holder_id   uuid not null,
    created_at  timestamptz not null,
    text_bg     text not null,
    text_en     text not null
);

-- A deleted account (user.deleted): when its plan data was erased here and when identity-service was told so. That waits
-- until no refund is owed any more. The id names nobody once identity-service has erased the account.
create table plan_holder_erasure (
    holder_id    uuid primary key,
    erased_at    timestamptz not null,
    confirmed_at timestamptz
);

alter table plan_confirmation enable row level security;
alter table plan_confirmation force row level security;
create policy plan_confirmation_holder on plan_confirmation
    using (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table plan_holder_erasure enable row level security;
alter table plan_holder_erasure force row level security;
create policy plan_holder_erasure_holder on plan_holder_erasure
    using (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (holder_id = nullif(current_setting('app.firm_id', true), '')::uuid);
