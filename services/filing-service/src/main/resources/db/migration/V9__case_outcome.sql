-- J20: where the interview of a case ended in a stop screen (rule pack outcome), if it did.
-- Rule keys and the pack version only: no answers, no text. Cleared when an answer change removes the outcome.
alter table tax_case
    add column outcome_key           text,
    add column outcome_reason        text check (outcome_reason in ('noReturn', 'notCovered', 'handoff')),
    add column outcome_question      text,
    add column outcome_pack_version  text,
    -- all four are set together or not at all
    add constraint tax_case_outcome_complete check (
        (outcome_key is null and outcome_reason is null and outcome_question is null and outcome_pack_version is null)
        or (outcome_key is not null and outcome_reason is not null)
    );
