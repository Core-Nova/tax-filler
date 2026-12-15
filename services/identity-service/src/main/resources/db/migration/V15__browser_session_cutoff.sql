-- Single sign-on at identity (owner's decision 2026-12-15, after P09): identity's browser session lives on after a sign-in,
-- so ending every session of a person (sign out everywhere, account deletion, admin lock or sign out everywhere, password
-- reset, a lost role) must also make every identity browser session of that person unusable. The time of the last such end
-- is kept here; a browser session whose sign-in is older is refused and asks for the password again. Only an account id and
-- a time, no personal or tax data. Only adds a table (expand only).
create table browser_session_cutoff (
    user_id  uuid        primary key references app_user (id) on delete cascade,
    ended_at timestamptz not null
);
