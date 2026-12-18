-- AF09 (flag firm.document_requests): scheduled reminders for open document requests. The sweep carries no firm: it
-- names itself (app.request_sweep, transaction-local) and may read which firms have an open request, then binds each
-- firm as usual. Nothing else is visible that way and nothing can be written.
create policy doc_request_sweep on doc_request for select
    using (current_setting('app.request_sweep', true) = 'on');
