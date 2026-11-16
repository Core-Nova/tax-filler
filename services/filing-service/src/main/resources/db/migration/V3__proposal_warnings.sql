-- Things the user should know before confirming, e.g. [{"code":"year_mismatch","documentYear":2025,"caseYear":2026}].
alter table proposal add column warnings jsonb not null default '[]'::jsonb;
