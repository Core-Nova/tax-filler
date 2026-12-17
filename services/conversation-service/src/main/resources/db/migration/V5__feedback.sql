-- AF43, client feedback: a portal contact's one-tap rating (1 to 5) of a filed job or a firm reply, with an optional comment.
-- The comment is personal data: sealed in sealed_content (type `feedback`), never here, in events or in logs.

-- One request per (job or message, contact). `member_sub` is the job's preparer or the reply's author. `rated_at` is the
-- first rating (it starts the 7 days in which it may change), `changed_at` the latest.
create table feedback (
    id           uuid primary key,
    firm_id      uuid not null,
    client_id    uuid not null,
    contact_sub  text not null,
    kind         text not null check (kind in ('job', 'message')),
    subject_id   uuid not null,
    member_sub   text,
    requested_at timestamptz not null,
    score        smallint check (score between 1 and 5),
    rated_at     timestamptz,
    changed_at   timestamptz,
    check ((score is null) = (rated_at is null) and (score is null) = (changed_at is null)),
    unique (firm_id, kind, subject_id, contact_sub)
);
create index feedback_contact on feedback (firm_id, contact_sub, requested_at desc);

-- The one prompt a contact is shown per day (Europe/Sofia).
create table feedback_prompt_day (
    firm_id     uuid not null,
    contact_sub text not null,
    day         date not null,
    feedback_id uuid not null references feedback (id) on delete cascade,
    primary key (firm_id, contact_sub, day)
);

alter table feedback enable row level security;
alter table feedback force row level security;
create policy feedback_firm on feedback
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table feedback_prompt_day enable row level security;
alter table feedback_prompt_day force row level security;
create policy feedback_prompt_day_firm on feedback_prompt_day
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
