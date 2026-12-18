-- AF17 (flag firm.booking): the client's booking link. A client contact books a free slot of their team; the booking is an AF16
-- calendar meeting (calendar_meeting, the contact its attendee) and `booking` only says that this meeting came from a booking,
-- by whom and for which slot. Ids, instants and minutes only: no names, no titles. Forced row-level security on firm_id.

-- The firm's rules for slots; one row per firm, none: the defaults of BookingSettings (30 minutes, no buffer, 4 weeks ahead,
-- 24 hours of notice, cancel or move up to 24 hours before).
create table booking_setting (
    firm_id        uuid primary key,
    slot_minutes   smallint not null check (slot_minutes between 10 and 240),
    buffer_minutes smallint not null check (buffer_minutes between 0 and 120),
    horizon_weeks  smallint not null check (horizon_weeks between 1 and 12),
    notice_hours   smallint not null check (notice_hours between 0 and 168),
    cancel_hours   smallint not null check (cancel_hours between 0 and 168),
    updated_at     timestamptz not null,
    updated_by     text not null
);

-- A member's weekly working hours in Europe/Sofia: ISO weekday (1 Monday to 7 Sunday) and minutes from midnight. A member with
-- no rows has no bookable time.
create table booking_hours (
    firm_id      uuid not null,
    member_sub   text not null,
    weekday      smallint not null check (weekday between 1 and 7),
    start_minute smallint not null check (start_minute between 0 and 1439),
    end_minute   smallint not null check (end_minute between 1 and 1440),
    check (end_minute > start_minute),
    primary key (firm_id, member_sub, weekday, start_minute)
);

-- Who works on a client group (practice.client.access_changed.v1: the lead, the backup and the assigned members), the team
-- whose slots the client sees. Replaced on every event, so a redelivery is harmless.
create table client_team (
    firm_id   uuid not null,
    client_id uuid not null,
    lead_sub  text,
    backup_sub text,
    members   text[] not null default '{}',
    primary key (firm_id, client_id)
);

-- A booking: the meeting, the member whose time it takes, the client group and the contact who booked it. Only a 'booked' row
-- holds the slot; the unique index is the last word when two bookings of one member's time race (the service takes a lock
-- first, so the loser gets 409 slot_taken instead of a constraint error).
create table booking (
    id          uuid primary key,
    firm_id     uuid not null,
    meeting_id  uuid not null references calendar_meeting (id),
    member_sub  text not null,
    client_id   uuid not null,
    contact_sub text not null,
    starts_at   timestamptz not null,
    ends_at     timestamptz not null check (ends_at > starts_at),
    status      text not null check (status in ('booked', 'cancelled')),
    created_at  timestamptz not null,
    updated_at  timestamptz not null,
    cancelled_at timestamptz
);
create unique index booking_member_start on booking (firm_id, member_sub, starts_at) where status = 'booked';
create unique index booking_meeting on booking (meeting_id);
create index booking_contact on booking (firm_id, contact_sub, starts_at);

alter table booking_setting enable row level security;
alter table booking_setting force row level security;
create policy booking_setting_firm on booking_setting
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table booking_hours enable row level security;
alter table booking_hours force row level security;
create policy booking_hours_firm on booking_hours
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table client_team enable row level security;
alter table client_team force row level security;
create policy client_team_firm on client_team
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);

alter table booking enable row level security;
alter table booking force row level security;
create policy booking_firm on booking
    using (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid)
    with check (firm_id = nullif(current_setting('app.firm_id', true), '')::uuid);
