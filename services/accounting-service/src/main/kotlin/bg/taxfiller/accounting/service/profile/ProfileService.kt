package bg.taxfiller.accounting.service.profile

import bg.taxfiller.accounting.event.AccountingEventRecorder
import bg.taxfiller.accounting.event.ProfileChange
import bg.taxfiller.accounting.event.ProfileFacts
import bg.taxfiller.accounting.mapper.RecordRowMapper
import bg.taxfiller.accounting.mapper.TypedPatch
import bg.taxfiller.accounting.model.AccountingPermissions
import bg.taxfiller.accounting.model.Caller
import bg.taxfiller.accounting.model.EntityDirectory
import bg.taxfiller.accounting.model.ListQuery
import bg.taxfiller.accounting.model.PageView
import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.RecordView
import bg.taxfiller.accounting.model.Stored
import bg.taxfiller.accounting.model.ValidationFailedException
import bg.taxfiller.accounting.model.Viewer
import bg.taxfiller.accounting.model.profile.ProfileData
import bg.taxfiller.accounting.model.profile.ProfileOnDay
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.repository.profile.ProfileStore
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.IdempotentCreates
import bg.taxfiller.accounting.service.MoveCommand
import bg.taxfiller.accounting.service.RecordSupport
import bg.taxfiller.records.ActionKind
import bg.taxfiller.records.HistoryPage
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.RecordAction
import bg.taxfiller.records.RecordRef
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.JsonNode
import java.time.LocalDate
import java.util.UUID

/** The accounting profiles of the firm's client entities: created for one entity, edited with their history by date. */
class ProfileService(
    private val store: ProfileStore,
    private val rows: RecordRowMapper<ProfileData>,
    private val entities: EntityDirectory,
    private val support: RecordSupport,
    private val creates: IdempotentCreates,
    private val merge: TypedPatch<ProfileData>,
    private val events: AccountingEventRecorder,
) {
    fun list(
        caller: Caller,
        query: ListQuery,
    ): PageView<ProfileData> =
        support.transactions.inFirm(caller.firmId) {
            val viewer = Viewer.of(caller)
            val page = store.list(viewer, query)
            PageView(
                page.rows.map { view(caller, rows.toModel(it)) },
                page.nextCursor,
                if (query.cursor == null) store.counts(viewer, query) else null,
            )
        }

    fun get(
        caller: Caller,
        id: UUID,
    ): RecordView<ProfileData> = support.transactions.inFirm(caller.firmId) { view(caller, read(caller, id)) }

    fun onDay(
        caller: Caller,
        id: UUID,
        day: LocalDate,
    ): ProfileOnDay = support.transactions.inFirm(caller.firmId) { ProfileOnDay.of(read(caller, id).data, day) }

    fun history(
        caller: Caller,
        id: UUID,
        limit: Int,
        cursor: String?,
    ): HistoryPage = support.historyPage(RecordRef(caller.firmId, RecordTypes.PROFILE, id), limit, cursor)

    /**
     * Makes the entity's profile; 409 `duplicate` when it has one. Which client group the entity belongs to is asked of
     * practice-service with the caller's token, before the transaction: an entity they may not see is the same 400 as
     * one that does not exist.
     */
    fun create(
        caller: Caller,
        request: CreateRequest,
        entityId: UUID,
        data: ProfileData,
    ): RecordView<ProfileData> {
        ProfileRules.check(data)
        val clientId = entities.find(entityId)?.clientId ?: throw ValidationFailedException("entityId", "not_found")
        val id = creates.once(caller, request) { insert(caller, clientId, entityId, data) }
        return get(caller, id)
    }

    private fun insert(
        caller: Caller,
        clientId: UUID,
        entityId: UUID,
        data: ProfileData,
    ): UUID {
        support.requireOnClient(caller, AccountingPermissions.WRITE, clientId)
        val now = support.now()
        val record = Stored(UUID.randomUUID(), caller.firmId, clientId, entityId, 1, ProfileStatus.ACTIVE, data, now, now)
        store.insert(rows.toRow(record))
        support.history(RecordTypes.PROFILE, record, support.created(caller))
        changed(caller, record, ProfileChange.CREATED)
        return record.id
    }

    fun edit(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
        patch: JsonNode,
    ): RecordView<ProfileData> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, ifMatch)
            if (current.status != ProfileStatus.ACTIVE) throw ValidationFailedException("status", "archived")
            val merged = merge.apply(current.data, patch)
            ProfileRules.check(merged.value)
            if (merged.changes.isEmpty()) {
                view(caller, current)
            } else {
                val updated = current.copy(version = current.version + 1, data = merged.value, updatedAt = support.now())
                store.update(rows.toRow(updated))
                support.history(RecordTypes.PROFILE, updated, support.edited(caller, merged.changes))
                changed(caller, updated, ProfileChange.EDITED)
                view(caller, updated)
            }
        }

    fun move(
        caller: Caller,
        id: UUID,
        command: MoveCommand,
    ): RecordView<ProfileData> =
        support.transactions.inFirm(caller.firmId) {
            val current = locked(caller, id, command.ifMatch)
            val move = support.allowed(ProfileStatus.MACHINE, current, command.to, Unit, caller)
            val updated = current.copy(version = current.version + 1, status = move.to, updatedAt = support.now())
            store.update(rows.toRow(updated))
            support.history(RecordTypes.PROFILE, updated, support.moved(caller, current.status, move.to))
            changed(caller, updated, if (move.to == ProfileStatus.ACTIVE) ProfileChange.RESTORED else ProfileChange.ARCHIVED)
            view(caller, updated)
        }

    private fun changed(
        caller: Caller,
        record: Stored<ProfileData>,
        change: ProfileChange,
    ) = events.profileChanged(caller.eventActorId, ProfileFacts(record.firmId, record.id, record.clientId, record.entityId, change))

    private fun read(
        caller: Caller,
        id: UUID,
    ): Stored<ProfileData> = store.find(caller.firmId, id)?.let(rows::toModel) ?: throw NotFoundException()

    private fun locked(
        caller: Caller,
        id: UUID,
        ifMatch: String?,
    ): Stored<ProfileData> {
        val record = store.lock(caller.firmId, id)?.let(rows::toModel) ?: throw NotFoundException()
        IfMatch.require(ifMatch, record.version)
        return record
    }

    private fun view(
        caller: Caller,
        record: Stored<ProfileData>,
    ): RecordView<ProfileData> {
        val edit =
            RecordAction("edit", ActionKind.EDIT).takeIf {
                record.status == ProfileStatus.ACTIVE && caller.may(AccountingPermissions.WRITE)
            }
        val actions = listOfNotNull(edit) + ProfileStatus.MACHINE.actions(record.status, Unit, caller::may)
        return RecordView(RecordTypes.PROFILE, record, ProfileStatus.MACHINE.status(record.status), actions, null)
    }
}
