-- Overrides only: a flag without a row here uses its default from flags/registry.yaml.
-- The rule is JSON (everyone, percentage, allowList, roles, variant); it holds subject ids and no personal data.
create table flag_value (
    flag_key    text        not null,
    environment text        not null,
    rule        jsonb       not null,
    updated_by  text        not null,
    updated_at  timestamptz not null,
    primary key (flag_key, environment)
);

-- Every change, oldest first: who (the token's act, else sub), when, the rule before and after.
create table flag_history (
    id          bigserial primary key,
    flag_key    text        not null,
    environment text        not null,
    changed_by  text        not null,
    changed_at  timestamptz not null,
    old_rule    jsonb,
    new_rule    jsonb
);

create index flag_history_flag on flag_history (flag_key, environment, id);
