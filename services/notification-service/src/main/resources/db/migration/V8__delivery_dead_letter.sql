-- AF22: the dead-letter state of a delivery whose retries ran out; `failed` is kept for a permanent refusal.
alter table notification_delivery drop constraint notification_delivery_status_check;
alter table notification_delivery add constraint notification_delivery_status_check
    check (status in ('scheduled', 'sending', 'retrying', 'sent', 'failed', 'dead', 'skipped', 'held'));

-- The newest delivery per account and channel (the status shown next to the channel settings).
create index notification_delivery_account_channel on notification_delivery (account_id, channel, updated_at desc);
