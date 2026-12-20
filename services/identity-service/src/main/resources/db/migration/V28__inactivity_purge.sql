-- V17: the inactivity purge (behind the flag privacy.inactivity_purge, off by default).
--
-- inactivity_since: the earliest time inactivity may be counted from. New accounts get their creation time; accounts
-- that exist when this runs get the time of the migration, because before it nobody was told that inactivity ends an
-- account, and last_sign_in_at was not kept for every sign-in method in the past. An account's last activity is the
-- latest of this, last_sign_in_at and its sessions' last refresh. Expand only: the previous release ignores the column.
alter table app_user add column inactivity_since timestamptz not null default now();

-- One open warning per account: the job claims the row in the transaction that writes the e-mail to the outbox, so an
-- account is warned once whichever replica runs. delete_after is the earliest deletion time named in the e-mail. A sign-in
-- after warned_at cancels the warning (the row is deleted). No address is stored here. The row goes with the account
-- (AccountErasureRepository.DEPENDENT_TABLES).
create table inactivity_warning (
    user_id      uuid        primary key references app_user (id) on delete cascade,
    warned_at    timestamptz not null,
    delete_after timestamptz not null
);

create index inactivity_warning_due on inactivity_warning (delete_after);
