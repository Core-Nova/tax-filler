-- practice-service (AF56): contact_consent keeps the order its decisions were recorded in, so a decision and its
-- withdrawal in the same instant still read back in order (the last one counts).

alter table contact_consent add column seq bigint generated always as identity;
