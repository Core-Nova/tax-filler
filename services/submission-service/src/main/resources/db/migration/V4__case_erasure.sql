-- The prepared copies of one return are deleted when filing-service deleted the return (`case.deleted`) or its health data
-- after a withdrawn consent (`case.health_data_erased`). Copies stay immutable otherwise: the delete runs with the
-- transaction-local `submission.erase = 'on'` of V2.
-- One row per such case: a copy of a version below `before_version` may not be stored any more, so a preparation that
-- read the return just before the deletion cannot bring it back. Every version of a deleted case is below it. Ids and a
-- version only. Expand only: an older build ignores the table.
create table erased_case (
    case_id        uuid primary key,
    before_version integer not null,
    erased_at      timestamptz not null
);
