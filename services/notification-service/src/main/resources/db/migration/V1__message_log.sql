-- What was asked of us and what happened. Deliberately holds no email address and no body:
-- the recipient is a user id, the content is rebuilt from the template if ever needed.
create table message_log (
    message_id        text primary key,
    template          text not null,
    locale            text not null,
    recipient_user_id uuid not null,
    status            text not null check (status in ('pending', 'sent', 'failed', 'refused', 'dead')),
    reason            text,
    failure           text,
    provider_id       text,
    attempts          integer not null default 0,
    created_at        timestamptz not null,
    updated_at        timestamptz not null
);

create index message_log_user on message_log (recipient_user_id, created_at);
