-- AF16 (flag firm.calendar): meetings of the firm calendar with attendees, reminders and one-click answers. The title is
-- kept here and never leaves in an event or a log. Forced row-level security on firm_id like every firm table.

-- A meeting: when (UTC instants plus the zone the people see it in), where, who organises it, the minutes before the start
-- at which the attendees are reminded, and a sequence that rises on every change to what an invitation says (UID is the id).
create table calendar_meeting (
    id            uuid primary key,
    firm_id       uuid not null,
    organiser_sub text not null,
    client_id     uuid,
    title         text not null check (length(title) between 1 and 200),
    starts_at     timestamptz not null,
    ends_at       timestamptz not null check (ends_at > starts_at),
    time_zone     text not null default 'Europe/Sofia',
    location      text check (location is null or length(location) <= 200),
    video_url     text check (video_url is null or (video_url like 'https://%' and length(video_url) <= 2000)),
    reminders     integer[] not null default '{}',
    status        text not null check (status in ('scheduled', 'cancelled')),
    sequence      integer not null default 0 check (sequence >= 0),
    version       integer not null default 1 check (version >= 1),
    created_at    timestamptz not null,
    updated_at    timestamptz not null
);
create index calendar_meeting_firm_start on calendar_meeting (firm_id, starts_at);

-- Who is invited (the organiser is not listed) and what each has answered.
create table calendar_attendee (
    firm_id      uuid not null,
    meeting_id   uuid not null references calendar_meeting (id) on delete cascade,
    account_sub  text not null,
    kind         text not null check (kind in ('member', 'contact')),
    response     text not null default 'needs_action' check (response in ('needs_action', 'accepted', 'declined', 'tentative')),
    responded_at timestamptz,
    primary key (meeting_id, account_sub)
);
create index calendar_attendee_account on calendar_attendee (firm_id, account_sub);

-- A reminder already sent: one row per meeting, start and minutes before, so the sweep sends each once (a moved meeting
-- has a new start and is reminded again).
create table calendar_reminder_sent (
    firm_id    uuid not null,
    meeting_id uuid not null references calendar_meeting (id) on delete cascade,
    starts_at  timestamptz not null,
    minutes    integer not null,
    sent_at    timestamptz not null,
    primary key (meeting_id, starts_at, minutes)
);

-- One-click answer links already used (the token's id), so a replayed link changes nothing.
create table calendar_rsvp_use (
    token_id   uuid primary key,
    firm_id    uuid not null,
    meeting_id uuid not null references calendar_meeting (id) on delete cascade,
    used_at    timestamptz not null
);

alter table calendar_meeting enable row level security;
alter table calendar_meeting force row level security;
create policy calendar_meeting_firm on calendar_meeting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table calendar_attendee enable row level security;
alter table calendar_attendee force row level security;
create policy calendar_attendee_firm on calendar_attendee
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table calendar_reminder_sent enable row level security;
alter table calendar_reminder_sent force row level security;
create policy calendar_reminder_sent_firm on calendar_reminder_sent
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table calendar_rsvp_use enable row level security;
alter table calendar_rsvp_use force row level security;
create policy calendar_rsvp_use_firm on calendar_rsvp_use
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

-- The reminder sweep carries no firm: it names itself (app.calendar_sweep, transaction-local) and may read which firms have
-- a meeting coming up, then binds each firm as usual. Nothing else is visible that way and nothing can be written.
create policy calendar_meeting_sweep on calendar_meeting for select
    using (current_setting('app.calendar_sweep', true) = 'on');
