-- AF43: what the satisfaction reports need. A rating of conversation-service's client feedback (conversation.feedback.rated.v1):
-- ids, a code and the score only; the comment never leaves conversation-service. A change of the rating within its 7 days
-- arrives again with a later `rated_at` and replaces the row. Forced row-level security like V1.
create table feedback_fact (
    firm_id     uuid not null,
    feedback_id uuid not null,
    client_id   uuid not null,
    member_id   text,
    kind        text not null check (kind in ('job', 'message')),
    score       smallint not null check (score between 1 and 5),
    rated_at    timestamptz not null,
    primary key (firm_id, feedback_id)
);
create index feedback_fact_member on feedback_fact (firm_id, member_id, rated_at);
create index feedback_fact_client on feedback_fact (firm_id, client_id, rated_at);

alter table feedback_fact enable row level security;
alter table feedback_fact force row level security;
create policy feedback_fact_firm on feedback_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
