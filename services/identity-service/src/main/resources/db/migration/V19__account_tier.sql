-- AC02: account tiers. Every account is `personal` (files for itself) or `accountant` (may also work for clients). The
-- tier follows the N01 verification: it is `accountant` exactly while the accountant profile is verified and the account
-- holds the ACCOUNTANT role, and the service keeps it so (AdminUserRepository.replaceRoles). Expand only: a column with a
-- default the older build ignores, and one more system reason for the profile decision (`downgraded_by_user`: the
-- person went back to a personal account themselves).
alter table app_user
    add column tier text not null default 'personal' check (tier in ('personal', 'accountant'));

update app_user u
   set tier = 'accountant'
 where u.status <> 'deleted'
   and exists (select 1 from accountant_profile p where p.user_id = u.id and p.status = 'verified')
   and exists (select 1 from role_assignment r where r.user_id = u.id and r.role = 'ACCOUNTANT');

alter table accountant_profile drop constraint accountant_profile_decision_reason_check;

alter table accountant_profile
    add constraint accountant_profile_decision_reason_check check (decision_reason is null or decision_reason in (
        'migrated', 'documents_ok', 'registration_not_found', 'identity_mismatch', 'not_an_accountant', 'incomplete',
        'misconduct', 'requested_by_user', 'role_removed', 'other', 'downgraded_by_user'));
