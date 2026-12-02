-- PV17, expand step: an answer the engine reports as obsolete (an earlier answer made its question not apply) is no
-- longer deleted; it is marked and left out of every read that feeds the engine. Answering the question again
-- replaces the value and clears the mark. Nullable, no default: existing rows stay as they are (active).
alter table answer add column obsolete_at timestamptz;
