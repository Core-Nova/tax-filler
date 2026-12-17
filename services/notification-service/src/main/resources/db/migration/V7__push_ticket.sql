-- O06: Expo hands out a ticket per accepted push; its receipt (read later) says whether the device took it, and
-- `DeviceNotRegistered` there removes the device. Only ids: no token, no text. Tickets go with their device.
create table push_ticket (
    ticket_id  text primary key,
    device_id  uuid not null references device_token (id) on delete cascade,
    created_at timestamptz not null
);

create index push_ticket_created on push_ticket (created_at);
