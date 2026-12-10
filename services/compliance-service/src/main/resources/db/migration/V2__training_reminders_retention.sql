-- compliance-service (AX09, slice B): the staff AML training log, the re-review reminders already sent, and the two
-- scheduled sweeps (re-review reminders, retention). Every firm-owned table has firm_id and forced row-level security.

-- Who took which AML training when. Entries are not edited: a wrong one is deleted by a partner and logged again.
-- member_id is the member's account id (token `sub`); `hours` keeps the decimal text the caller sent ("2.0").
create table training_entry (
    id         uuid primary key,
    firm_id    uuid not null,
    member_id  uuid not null,
    trained_on date not null,
    topic      text not null check (length(topic) between 1 and 200),
    hours      text check (hours is null or hours ~ '^[0-9]{1,2}(\.[05])?$'),
    provider   text check (provider is null or length(provider) <= 200),
    created_by text not null,
    created_at timestamptz not null
);
create index training_entry_firm on training_entry (firm_id, trained_on desc, created_at desc, id desc);
create index training_entry_member on training_entry (firm_id, member_id, trained_on desc);

-- One row per approved file and review date whose reminder went out, so the sweep reminds once per review date.
create table aml_review_reminder (
    firm_id     uuid not null,
    aml_file_id uuid not null,
    next_review date not null,
    sent_at     timestamptz not null,
    primary key (firm_id, aml_file_id, next_review)
);

-- the sweeps' lookups
create index aml_file_keep_until on aml_file ((data ->> 'keepUntil')) where (data ->> 'keepUntil') is not null;
create index aml_file_approved_review on aml_file ((data ->> 'nextReview')) where status = 'approved';

alter table training_entry enable row level security;
alter table training_entry force row level security;
create policy training_entry_firm on training_entry
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table aml_review_reminder enable row level security;
alter table aml_review_reminder force row level security;
create policy aml_review_reminder_firm on aml_review_reminder
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The re-review sweep carries no firm: it names itself (app.review_sweep, transaction-local) and may read the firm and
-- id of approved files and the reminders already sent, then binds each file's firm as usual. Nothing else is visible
-- that way, and nothing can be written.
create policy aml_file_review_sweep on aml_file for select
    using (status = 'approved' and current_setting('app.review_sweep', true) = 'on');
create policy aml_review_reminder_review_sweep on aml_review_reminder for select
    using (current_setting('app.review_sweep', true) = 'on');

-- The retention sweep likewise (app.retention_sweep): it sees only files that carry a keepUntil date (former clients),
-- read-only, and deletes each in a transaction bound to its firm.
create policy aml_file_retention_sweep on aml_file for select
    using ((data ->> 'keepUntil') is not null and current_setting('app.retention_sweep', true) = 'on');
