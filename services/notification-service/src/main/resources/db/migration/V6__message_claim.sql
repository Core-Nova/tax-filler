-- A lease on a message while one replica sends it (O08). Two deliveries of the same message id that overlap (the queue
-- redelivers after its ack wait, a replica restarts, a duplicate publish) can no longer both reach the provider: the second
-- one finds the lease and asks the queue to try again later. A replica that dies holding a lease frees it by time.
-- No address, no text.
alter table message_log add column claimed_until timestamptz;
