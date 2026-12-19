-- OP08: help articles managed in the admin panel and the support inbox.
-- Articles are reference text (no personal data); one article per slug and language.
create table help_article (
    id           uuid        primary key,
    slug         text        not null,
    language     text        not null,
    category     text        not null,
    title        text        not null,
    body         text        not null,
    status       text        not null,
    created_by   text        not null,
    updated_by   text        not null,
    created_at   timestamptz not null,
    updated_at   timestamptz not null,
    published_at timestamptz,
    unique (slug, language)
);

create index help_article_listing on help_article (language, status, updated_at desc);

-- A person's support request. owner_id is the token `sub`; message and replies are personal data (never logged).
create table support_request (
    id         uuid        primary key,
    owner_id   text        not null,
    category   text        not null,
    message    text        not null,
    status     text        not null,
    created_at timestamptz not null,
    updated_at timestamptz not null,
    closed_at  timestamptz,
    closed_by  text
);

create index support_request_owner on support_request (owner_id, created_at desc);
create index support_request_status on support_request (status, created_at);

-- A staff answer; author_id is the staff member's token `act`, else `sub`.
create table support_reply (
    id         uuid        primary key,
    request_id uuid        not null references support_request (id) on delete cascade,
    author_id  text        not null,
    message    text        not null,
    created_at timestamptz not null
);

create index support_reply_request on support_reply (request_id, created_at);
