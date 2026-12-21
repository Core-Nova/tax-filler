-- AF61: the portal's "sent" list reads an account's deliveries newest first, grouped by command, on every channel.
create index notification_delivery_account_recent on notification_delivery (account_id, created_at desc);
