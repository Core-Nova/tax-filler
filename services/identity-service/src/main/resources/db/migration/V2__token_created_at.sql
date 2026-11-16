-- When each link was issued, for the resend limits (1 a minute, 5 a day per account).
alter table one_time_token add column created_at timestamptz not null default now();

create index one_time_token_user_created on one_time_token (user_id, purpose, created_at);
