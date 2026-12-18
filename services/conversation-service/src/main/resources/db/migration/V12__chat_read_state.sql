-- AF15 (flag firm.live_chat): the read marker of a client's chat per participant. A portal contact's marker lives in the
-- same table as the members' (AF13), keyed by their account id; `reader_kind` tells the two sides apart so each side sees
-- when the other last read ("seen"). Additive only: existing rows are members' markers. No message text, no name.
alter table thread_member_read add column reader_kind text not null default 'member';
alter table thread_member_read add constraint thread_member_read_kind check (reader_kind in ('member', 'contact'));
create index thread_member_read_thread on thread_member_read (firm_id, thread_id, reader_kind);
