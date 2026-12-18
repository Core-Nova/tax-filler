-- G17: when the person last proved who they are in this session: the sign-in that handed out its first code
-- (single sign-on keeps the browser's sign-in time, not the time of the code), moved on by a re-authentication.
-- Changes of sign-in methods and of the second factor need it within the last few minutes. Null: unknown, never recent.
alter table authorization_session add column authenticated_at timestamptz;
