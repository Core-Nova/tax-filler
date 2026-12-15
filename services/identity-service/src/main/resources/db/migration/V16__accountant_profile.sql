-- N01: accountant profile and its manual verification by platform staff. One row per account that asked to work as an
-- accountant. Holds a display name and an optional professional registration number the person typed themselves (no
-- EGN, no documents); the decision is a closed reason code, never free text. decided_by is the staff member's account
-- id (null for the backfill). The ACCOUNTANT role follows the status: verified holds it, every other status does not.
-- Only adds a table and rows (expand only).
create table accountant_profile (
    user_id             uuid        primary key references app_user (id) on delete cascade,
    display_name        text        not null check (length(display_name) between 1 and 120),
    registration_number text        check (registration_number is null or length(registration_number) between 1 and 40),
    status              text        not null check (status in ('pending', 'verified', 'rejected', 'suspended')),
    submitted_at        timestamptz not null,
    decided_by          uuid,
    decided_at          timestamptz,
    decision_reason     text        check (decision_reason is null or decision_reason in (
                                        'migrated', 'documents_ok', 'registration_not_found', 'identity_mismatch',
                                        'not_an_accountant', 'incomplete', 'misconduct', 'requested_by_user',
                                        'role_removed', 'other')),
    updated_at          timestamptz not null
);

create index accountant_profile_status on accountant_profile (status, submitted_at);

-- Backfill: everyone who holds ACCOUNTANT today was given it by an admin before verification existed, so they keep it as
-- verified. The display name is a neutral placeholder (the person can see it on their profile); no address is copied.
insert into accountant_profile (user_id, display_name, status, submitted_at, decided_by, decided_at, decision_reason, updated_at)
select r.user_id, 'Accountant', 'verified', now(), null, now(), 'migrated', now()
  from role_assignment r
  join app_user u on u.id = r.user_id
 where r.role = 'ACCOUNTANT' and u.status <> 'deleted'
on conflict (user_id) do nothing;
