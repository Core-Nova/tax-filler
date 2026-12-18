-- AF37 (flag firm.inbox_tools): the firm inbox. A triage item can wait on the client (`waiting`), and a firm sets how
-- many hours a first reply may take. The SLA itself is computed when read from the item's creation time and its
-- `firstReplyAt`; nothing about it is stored per item here. No personal data.
alter table triage_item drop constraint triage_item_status_check;
alter table triage_item add constraint triage_item_status_check
    check (status in ('new','assigned','waiting','snoozed','done'));

create table inbox_settings (
    firm_id           uuid primary key,
    first_reply_hours integer check (first_reply_hours is null or first_reply_hours between 1 and 720),
    updated_at        timestamptz not null,
    updated_by        text not null
);

alter table inbox_settings enable row level security;
alter table inbox_settings force row level security;
create policy inbox_settings_firm on inbox_settings
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
