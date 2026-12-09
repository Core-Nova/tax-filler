-- conversation-service (AX08, slice C): the firm's own e-mail to its clients and message templates, on the same record
-- shape as the other record tables.

-- Firm e-mail. Recipients, subject and body are sealed in sealed_content (type `mail`); `label` is the keyed index of
-- the whole subject (`subjectIndex`), what `q` matches. `sendAt` is when a scheduled mail goes out.
create table mail (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid not null,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','scheduled','sent','opened','replied','bounced')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'subjectIndex', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index mail_firm on mail (firm_id, status, created_at desc);
create index mail_scheduled on mail (((data ->> 'sendAt'))) where status = 'scheduled';

-- Templates and snippets: placeholders only, never client data, so not sealed; `label` is the name (`q`, `sort=name`).
create table template (
    id         uuid primary key,
    firm_id    uuid not null,
    client_id  uuid,
    version    integer not null check (version >= 1),
    status     text not null check (status in ('draft','live','archived')),
    data       jsonb not null,
    label      text generated always as (coalesce(data ->> 'name', '')) stored,
    created_at timestamptz not null,
    updated_at timestamptz not null
);
create index template_firm on template (firm_id, status, label);

alter table mail enable row level security;
alter table mail force row level security;
create policy mail_firm on mail
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table template enable row level security;
alter table template force row level security;
create policy template_firm on template
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The schedule sweep (app.sweep = 'mail', transaction-local) may read which mails are scheduled, across firms, to send
-- each in a transaction bound to its own firm. Ids and the time only are read that way; nothing can be written.
create policy mail_schedule_sweep on mail for select
    using (status = 'scheduled' and current_setting('app.sweep', true) = 'mail');
