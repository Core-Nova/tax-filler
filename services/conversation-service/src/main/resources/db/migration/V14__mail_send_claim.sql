-- AX08 leftover (expand only): a committed claim before a firm e-mail is handed to the mail provider, so a failure after
-- the provider accepted it (a later write, the commit) can never lead to a second hand-over. One row per mail:
--   claimed  the hand-over is about to happen or happened with no outcome recorded: never send again by itself
--   accepted the provider took the mail (its id is in outbound_message): only the local finish is left
--   sent     the mail is finished (status `sent`), kept as the record of the claim
-- `from_status` is where the mail goes back to when the provider refused it before accepting. Ids, a state and times only:
-- no subject, no address, no body.

create table mail_send_claim (
    firm_id     uuid        not null,
    mail_id     uuid        not null,
    state       text        not null check (state in ('claimed', 'accepted', 'sent')),
    from_status text        not null check (from_status in ('draft', 'scheduled')),
    claimed_at  timestamptz not null,
    settled_at  timestamptz,
    primary key (firm_id, mail_id)
);

alter table mail_send_claim enable row level security;
alter table mail_send_claim force row level security;
create policy mail_send_claim_firm on mail_send_claim
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The new mail status `send_check`: the hand-over is claimed and its outcome is not recorded (widens the check only).
alter table mail drop constraint mail_status_check;
alter table mail add constraint mail_status_check
    check (status in ('draft','scheduled','send_check','sent','opened','replied','bounced'));
