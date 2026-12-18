-- AF04: the backup of a client group (practice.client.access_changed.v1 `backupId`): takes the client's new messages
-- when the lead left the firm, or is away with no cover who may take them. Null without one.
alter table client_lead add column backup_sub text;
