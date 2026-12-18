-- AF13 (flag firm.thread_states): what each member has read of a thread. A thread's `lastDirection` and `waitingSince`
-- (who owes the next answer, and since when) live in its `data`; the first-reply hours of AF37 are the response-time target.
-- Here only the per-member read marker: incoming messages created after `read_at` are unread for that member. Member ids
-- are account ids (token `sub`); no message text, no address, no name.
create table thread_member_read (
    firm_id    uuid        not null,
    thread_id  uuid        not null,
    member_sub text        not null,
    read_at    timestamptz not null,
    primary key (firm_id, thread_id, member_sub)
);

alter table thread_member_read enable row level security;
alter table thread_member_read force row level security;
create policy thread_member_read_firm on thread_member_read
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
