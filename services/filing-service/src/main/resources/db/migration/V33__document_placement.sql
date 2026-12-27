-- TX21: the document type a person put an uploaded document under, when they kept it on the tile they added it to or moved
-- it, whatever type the scanner read (`doc_type`). Null: not decided. A type key, never a value of the document.
-- Expand only: a nullable column; the previous release ignores it.
alter table proposal add column placed_type text check (placed_type is null or placed_type ~ '^[a-z][a-z0-9_]{0,63}$');
