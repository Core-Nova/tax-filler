-- conversation-service (AX08, slice B): threads, messages and client chat, team comments with mentions.

-- A thread's `q` matches its whole subject through a keyed index (`subjectIndex`, an HMAC of the lower-case subject):
-- subjects are sealed, so they are never stored or searched in the clear.
-- contract: thread.label was never read (no thread route before this slice); it becomes a generated column.
alter table thread drop column label;
alter table thread add column label text generated always as (coalesce(data ->> 'subjectIndex', '')) stored;
create index thread_client_chat on thread (firm_id, client_id, (data ->> 'channel'), status);

-- Team comments on any record, keyed by a record reference (`work:job:{id}`). The text is personal data: sealed in
-- sealed_content (type `comment`) and erased when the comment is deleted; the row stays as a "comment deleted" line.
-- `client_id` is the commented record's client group as its owner said when the comment was written (who may see it
-- follows); `mentions` are account ids.
create table comment (
    id         uuid primary key,
    firm_id    uuid not null,
    record_ref text not null check (record_ref ~ '^[a-z]+:[a-z-]+:[0-9a-f-]{36}$'),
    client_id  uuid,
    author_id  text not null,
    mentions   text[] not null default '{}',
    version    integer not null check (version >= 1),
    created_at timestamptz not null,
    edited_at  timestamptz,
    deleted_at timestamptz
);
create index comment_record on comment (firm_id, record_ref, created_at, id);

alter table comment enable row level security;
alter table comment force row level security;
create policy comment_firm on comment
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
