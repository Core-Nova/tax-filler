package bg.taxfiller.practice.service

import bg.taxfiller.practice.mapper.RecordRowMapper
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.ServiceKind
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.repository.RecordReader
import bg.taxfiller.records.DuplicateRecordException
import com.fasterxml.jackson.databind.node.ObjectNode
import java.util.UUID

/** The firm's service catalogue by service key (`vat_monthly`), as engagements and proposal lines name it. */
class ServiceCatalogue(
    private val reader: RecordReader,
    private val rows: RecordRowMapper,
) {
    fun find(
        firmId: UUID,
        key: String,
    ): StoredRecord? = reader.withField(RecordTables.SERVICE, firmId, KEY, key).firstOrNull()?.let(rows::toModel)

    /** The service [key] when it is offered (`live`); 400 on [field] (`not_found`, `retired`) otherwise. */
    fun requireLive(
        firmId: UUID,
        key: String,
        field: String,
    ): StoredRecord {
        val service = find(firmId, key) ?: throw ValidationFailedException(field, "not_found")
        if (service.status != ServiceKind.LIVE) throw ValidationFailedException(field, "retired")
        return service
    }

    companion object {
        const val KEY = "key"
        const val RECURRENCE = "recurrence"
    }
}

/**
 * Catalogue services: written by holders of `firm.manage`, of no client group. The key is unique in the firm (409
 * `duplicate`) and never changes, since engagements and proposals name the service by it; a service with engagements
 * is retired, not deleted.
 */
class ServiceRules(
    private val catalogue: ServiceCatalogue,
    private val reader: RecordReader,
) : RecordRules {
    override val type = ServiceKind.type

    override fun clientIdOf(draft: Draft): UUID = draft.id

    override fun prepare(draft: Draft): ObjectNode {
        val key = draft.data.path(ServiceCatalogue.KEY).asText()
        val before = draft.before
        if (before != null && before.data.path(ServiceCatalogue.KEY).asText() != key) {
            throw ValidationFailedException(ServiceCatalogue.KEY, "immutable")
        }
        val other = catalogue.find(draft.caller.firmId, key)
        if (other != null && other.id != draft.id) throw DuplicateRecordException()
        return draft.data
    }

    override fun deleteBlocker(record: StoredRecord): String? {
        val key = record.data.path(ServiceCatalogue.KEY).asText()
        return if (reader.withField(RecordTables.ENGAGEMENT, record.firmId, SERVICE_KEY, key).isNotEmpty()) "has_engagements" else null
    }

    private companion object {
        const val SERVICE_KEY = "serviceKey"
    }
}
