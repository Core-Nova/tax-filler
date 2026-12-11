-- What reminder e-mails were asked for (U08, U09), so a repeated event or sweep asks once.
-- subject is the taxpayer's id (document_ready) or the case id (return_unfinished_*); marker is the time of the last
-- request (document_ready, at most one an hour) or the case's last activity the reminder was for (return_unfinished_*).
-- No address, no text, no document or answer.
create table reminder_log (
    subject uuid        not null,
    kind    text        not null,
    marker  timestamptz not null,
    primary key (subject, kind)
);
