-- PV11: client approval of an accountant-prepared return. When the client sends the return back
-- (awaiting_client_approval -> in_progress) they may say why; the note is shown to whoever reads the case
-- and is cleared by the next status change. Never copied into an event or a log.
alter table tax_case
    add column status_note text check (char_length(status_note) <= 500);
