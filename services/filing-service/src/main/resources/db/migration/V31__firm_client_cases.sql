-- AF57, AF60: the questionnaire of a firm's client. Her own case, shared with the firm by a firm grant (AX04).
--
-- tax_case.firm_id         the firm she fills the questionnaire for (practice-service firm id); null for self-filing
-- tax_case.firm_client_id  the firm's client record of her (practice-service client id); set with firm_id
-- tax_case.submitted_at    when she said the questionnaire is ready for the firm (POST /v1/cases/{id}/submit)
-- tax_case.paid_on         her own note of the day she paid the tax (POST /v1/cases/{id}/paid-note); nothing checks it
--
-- answer.value_enc / value_kid  an answer of a case with firm_id is sealed with the taxpayer's data key (V26, key id
--                               `dek:1`, associated data `taxpayer|case|value_enc`) and `value` stays null.
--
-- Expand only: new nullable columns, and `answer.value` may now be null. The previous release never sees a sealed answer:
-- firm-client cases are opened only with the flags portal.questionnaire and privacy.taxpayer_keys on, after the rollout.
alter table tax_case
    add column firm_id uuid,
    add column firm_client_id uuid,
    add column submitted_at timestamptz,
    add column paid_on date,
    add constraint tax_case_firm_client check ((firm_id is null) = (firm_client_id is null));

create index tax_case_firm on tax_case (firm_id) where firm_id is not null;

alter table answer
    alter column value drop not null,
    add column value_enc text,
    add column value_kid text,
    add constraint answer_value_sealed check ((value_enc is null) = (value_kid is null)),
    add constraint answer_value_one check ((value is null) <> (value_enc is null));
