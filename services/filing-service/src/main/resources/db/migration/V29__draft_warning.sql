-- V17: the draft purge (behind the flag privacy.draft_purge, off by default). One open warning per unfinished return of
-- a taxpayer's own: the job claims the row in the transaction that writes case.draft_expiring to the outbox, so the
-- owner is told once whichever replica runs. delete_after is the earliest deletion named in the e-mail. Any change of
-- the case after warned_at (tax_case.updated_at) cancels the warning. Ids and times only; the row goes with the case.
create table draft_warning (
    case_id      uuid        primary key references tax_case (id) on delete cascade,
    warned_at    timestamptz not null,
    delete_after timestamptz not null
);

create index draft_warning_due on draft_warning (delete_after);
