-- V07: the e-mail that tells an account a material new version of a legal document applies from a date (template
-- `terms_changed`, 14 days before). One row per account, document and version: the job claims the row in the same
-- transaction that publishes the request, so each account is told once per version, whichever replica runs the job.
-- No address is stored here. The rows go with the account (AccountErasureRepository.DEPENDENT_TABLES).
create table legal_change_notice (
    user_id     uuid        not null references app_user (id) on delete cascade,
    document    text        not null,
    version     text        not null,
    notified_at timestamptz not null,
    primary key (user_id, document, version)
);
