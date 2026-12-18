# libs/records

The record pattern of the firm services (AX05; design: "Firm workspace architecture", section "One shape for every
record"; contract shapes in [contracts/openapi/practice.yaml](../../contracts/openapi/practice.yaml) components).
Every firm record travels as a `RecordEnvelope`, changes through a `StateMachine`, keeps a history and is scoped to
one firm twice: by `firm_id` in every query and by PostgreSQL row-level security.

| Piece                                                  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `RecordEnvelope`, `RecordPage`, `RecordStatus`, `Tone` | The wire shape: `id, type, version, firmId, data, status{key,tone}, actions, lock`. Services send status keys; the BFF adds labels.                                                                                                                                                                                                                                                                                                              |
| `StateMachine`, `Transition`                           | Statuses with tones and the moves between them. `actions(...)` lists what this caller may do now; `move(...)` finds a move (409 `transition_not_allowed`) and runs its guard (403 with a workflow reason such as `reviewer_must_differ`). `targetOf(status, key)` names a move by its action key (bulk actions).                                                                                                                                 |
| `LockReason`, `RecordLock`, `requireUnlocked`          | Issued, signed, filed or sent records never change: 409 `record_locked` with `lockReason`.                                                                                                                                                                                                                                                                                                                                                       |
| `IfMatch`                                              | Edits and moves carry the version read (`If-Match: "7"`): missing is 428 `if_match_required`, stale is 409 `record_changed` with `currentVersion`. `ETag` on reads.                                                                                                                                                                                                                                                                              |
| `MergePatch`                                           | JSON Merge Patch (RFC 7396) of `data` and the changed field names for the history.                                                                                                                                                                                                                                                                                                                                                               |
| `ActivityLog`, `HistoryLine`                           | The history (`record_activity`), written in the transaction of the change; field names only, never values. Pages newest first with a cursor.                                                                                                                                                                                                                                                                                                     |
| `IdempotencyStore`                                     | `Idempotency-Key` on creates: a retry returns the first answer; the same key with another body is 422 `idempotency_key_reused`. Only a hash of the body is kept.                                                                                                                                                                                                                                                                                 |
| `FirmScope`, `RecordsSchema.rowLevelSecurity`          | Binds the firm of the transaction (`app.firm_id`, transaction-local) and the forced RLS policy per table: no firm bound, no rows.                                                                                                                                                                                                                                                                                                                |
| `AccessProjection`                                     | The service's copy of `client_access` and `member_status` from events; it is the `FirmFacts` bean, so a deactivated member or an unassigned person is refused at once (`member_inactive`, 404). With `portal = true` also `portal_access` (`PortalGrant`, `PortalRights`): a portal contact's rights on the record's client (`portalAccess`). `isActiveMember` (AF04) is the strict question (unknown is no) for naming people on an assignment. |
| `FirmScopedFacts`                                      | Wraps the projection for the guard: reads it in a transaction bound to the decision's firm (the tables are under forced RLS and the guard decides before the handler's transaction). Wire `FirmScopedFacts(projection, scope, tx)` as the `FirmFacts` bean.                                                                                                                                                                                      |
| `AbsenceCover`, `AbsenceProjection`                    | AF05: who takes what the system gives to a member who is away. The pure rule (a day, the absences, who may take it) and the service's copy of identity's memberships and absences (`member_directory`, `member_absence`).                                                                                                                                                                                                                        |

Problems are `ProblemException`s from libs/web; 409s carry their extension members (`currentVersion`, `lockReason`,
`reason`) at the top level of the body.

## Using it in a firm service

1. `implementation(project(":libs:records"))`.
2. First Flyway migration: paste `RecordsSchema.TABLES`, then `RecordsSchema.rowLevelSecurity(t)` for each of
   `RecordsSchema.FIRM_TABLES` and for each of your own firm-owned tables (they all have `firm_id`).
3. Beans: `ActivityLog`, `IdempotencyStore`, `FirmScope`, `AccessProjection`, and `FirmScopedFacts` over it as the
   `FirmFacts` bean (it replaces `FirmFacts.NONE`).
4. Every transaction starts with `firmScope.bind(firmId)`; every query still filters by `firm_id`.
5. Feed `AccessProjection` from `practice.client.access_changed.v1` and `identity.member.*.v1`.
6. A service that serves portal contacts also copies `RecordsSchema.PORTAL_TABLES` (with `rowLevelSecurity` for
   `PORTAL_FIRM_TABLES`), wires `AccessProjection(jdbc, portal = true)` and feeds `portalAccessChanged` from
   `practice.portal.access_changed.v1`. An active access gives `portal.read`, `portal.message` and `portal.<right>` per
   right (`sign`, `pay`, `upload`, `approve`) on its client group; anything else gives none.
7. A service where the system assigns records to members copies `RecordsSchema.ABSENCE_TABLES` (with `rowLevelSecurity`
   for `ABSENCE_FIRM_TABLES`), wires `AbsenceProjection`, feeds it from `identity.member.joined.v1`, `.absence_set.v1`
   and `.absence_removed.v1`, and asks `coverFor` before it assigns. What a person assigns is not asked about. `mayTake` and `available` (AF04)
   tell whether a client group's lead or backup can take its messages (active, allowed on the client, not away).

Not here yet: cursor paging of record lists (practice-service pages by offset for now).

- Build and test: `.\gradlew.bat :libs:records:check` (the database test uses the PostgreSQL of `pnpm infra:up`, in a
  throwaway schema of the filing database).
