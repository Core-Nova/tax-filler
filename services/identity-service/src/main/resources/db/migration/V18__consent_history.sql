-- D15: consents become an append-only history. Every decision (given or withdrawn) is a new row with the version of
-- the document, the channel (web or app; null for rows carried over from `consent`) and the time; the newest row of a
-- purpose wins. Expand only: a new table filled from `consent`. The older build still reads and writes `consent`, and
-- this build keeps writing given consents there too, until a later release drops it.
create table consent_record (
    id         bigint generated always as identity primary key,
    user_id    uuid not null references app_user (id) on delete cascade,
    purpose    text not null,
    version    text not null,
    decision   text not null check (decision in ('given', 'withdrawn')),
    channel    text check (channel in ('web', 'app')),
    decided_at timestamptz not null
);

create index consent_record_user on consent_record (user_id, purpose, id);

insert into consent_record (user_id, purpose, version, decision, channel, decided_at)
select user_id, kind, version, 'given', null, given_at
from consent
order by given_at, kind;
