-- AX08 leftover (flag firm.mail): the provider's delivery events (delivered, bounced, opened) move the firm's sent mail.
-- `outbound_message` keeps the id the mail sender gave each sent mail (SMTP: the Message-ID set here), so an event finds
-- its mail; `delivery_event` keeps the provider event ids already applied (idempotency) with the type and time only.
-- No address, no subject, no provider diagnostic text here.

create table outbound_message (
    provider_message_id text primary key check (length(provider_message_id) between 1 and 300),
    firm_id             uuid not null,
    mail_id             uuid not null,
    thread_id           uuid,
    created_at          timestamptz not null
);
create index outbound_message_mail on outbound_message (firm_id, mail_id);
create index outbound_message_thread on outbound_message (firm_id, thread_id, created_at) where thread_id is not null;

create table delivery_event (
    firm_id     uuid not null,
    event_id    text not null check (length(event_id) between 1 and 200),
    mail_id     uuid not null,
    type        text not null check (type in ('delivered', 'bounced', 'opened')),
    occurred_at timestamptz not null,
    received_at timestamptz not null,
    primary key (firm_id, event_id)
);

alter table outbound_message enable row level security;
alter table outbound_message force row level security;
create policy outbound_message_firm on outbound_message
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table delivery_event enable row level security;
alter table delivery_event force row level security;
create policy delivery_event_firm on delivery_event
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- A delivery event carries no firm: after the provider's signature, the service names the event's message id
-- (app.provider_message, transaction-local) and may read that one row to learn the firm and mail. Select only.
create policy outbound_message_route on outbound_message for select
    using (provider_message_id = nullif(current_setting('app.provider_message', true), ''));
