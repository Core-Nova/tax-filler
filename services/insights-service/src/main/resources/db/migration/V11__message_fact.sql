-- AF26: what the "reply times" report needs. A message of conversation-service: a client's message that arrived
-- (conversation.message.received.v1, direction `in`) or a member's reply (conversation.reply.sent.v1, direction `out`,
-- with its author). Ids, a code and the instant only, never the text, a sender or a recipient. A redelivery keeps the row.
-- Forced row-level security like V1.
create table message_fact (
    firm_id    uuid not null,
    message_id uuid not null,
    thread_id  uuid not null,
    client_id  uuid,
    direction  text not null check (direction in ('in', 'out')),
    member_id  text,
    at         timestamptz not null,
    primary key (firm_id, message_id)
);
create index message_fact_thread on message_fact (firm_id, thread_id, at);

alter table message_fact enable row level security;
alter table message_fact force row level security;
create policy message_fact_firm on message_fact
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
