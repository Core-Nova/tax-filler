-- PV13b: a support member may end an opened break-glass session before its token runs out. The BFF drops the token it
-- holds and identity records when the session ended (status 'ended', ended_at). Expand only: a new nullable column and
-- one more allowed status; an older build never writes 'ended'.
alter table break_glass_session add column ended_at timestamptz;

alter table break_glass_session drop constraint break_glass_session_status_check;
alter table break_glass_session
    add constraint break_glass_session_status_check check (status in ('pending', 'approved', 'rejected', 'opened', 'ended'));

create index break_glass_session_requester on break_glass_session (requested_by, created_at);
