-- AX12: conversation-service announces threads to the search feed (docType `thread`): kind, client group and state only, with a fixed neutral label; never a subject.
alter table search_doc drop constraint search_doc_doc_type_check;
alter table search_doc
    add constraint search_doc_doc_type_check check (doc_type in ('client', 'entity', 'person', 'job', 'file', 'invoice', 'thread'));
