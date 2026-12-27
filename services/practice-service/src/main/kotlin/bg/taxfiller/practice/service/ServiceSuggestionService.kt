package bg.taxfiller.practice.service

import bg.taxfiller.catalogue.SuggestRule
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.ClientSuggestions
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.EntityFacts
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.Suggestion
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** Whether a catalogue service fits an entity's facts; a fact nobody entered never fits a rule that asks for it. */
object SuggestionRules {
    fun fits(
        rule: SuggestRule,
        facts: EntityFacts,
    ): Boolean {
        val kind = rule.kinds.isEmpty() || facts.kind in rule.kinds
        val vat = rule.vatRegistered == null || rule.vatRegistered == facts.vatRegistered
        val employees = rule.employees == null || rule.employees == facts.employees?.let { it > 0 }
        return kind && vat && employees && rule.dormant == facts.dormant
    }

    /** The facts not known that some rule asks for; a dormant entity is asked nothing. */
    fun missing(
        facts: EntityFacts,
        rules: List<SuggestRule>,
    ): List<String> =
        listOfNotNull(
            "vatRegistered".takeIf { facts.vatRegistered == null && rules.any { rule -> rule.vatRegistered != null } },
            "employees".takeIf { facts.employees == null && facts.kind != PERSON && rules.any { rule -> rule.employees != null } },
        ).takeUnless { facts.dormant }.orEmpty()

    private const val PERSON = "person"
}

/**
 * The services a client could need, from the facts of its entities (kind, VAT, employees, dormant), without the ones an
 * entity is engaged for (TX04, flag `firm.service_catalogue`). Deterministic: the rules and the reasons are the
 * catalogue's, a person decides. `client.read` on the client was decided before the handler; a closed entity is left out.
 */
class ServiceSuggestionService(
    private val core: RecordCore,
    private val library: ServiceCatalogueLibrary,
) {
    private val store = core.store

    fun of(
        caller: Caller,
        clientId: UUID,
    ): ClientSuggestions {
        val data = library.catalogue()
        val ruled = data.services.mapNotNull { service -> service.suggest?.let { service to it } }
        return core.transactions.inFirm(caller.firmId) {
            store.reader.find(RecordTables.CLIENT_GROUP, caller.firmId, clientId) ?: throw NotFoundException()
            val own = library.ownServices(caller, data)
            val engaged =
                records(
                    caller,
                    RecordTables.ENGAGEMENT,
                    clientId,
                ).filter { it.status == EngagementKind.ACTIVE }.map(::keyOf).toSet()
            val entities = records(caller, RecordTables.ENTITY, clientId).filter { it.status != CLOSED }.associateWith(::facts)
            ClientSuggestions(
                entities.flatMap { (entity, facts) ->
                    ruled
                        .filter { (service, rule) ->
                            SuggestionRules.fits(rule, facts) && (entity.id.toString() to service.key) !in engaged
                        }.map { (service, rule) -> Suggestion(service, rule, entity.id, own[service.key]) }
                },
                entities.flatMap { (entity, facts) -> SuggestionRules.missing(facts, ruled.map { it.second }).map { entity.id to it } },
            )
        }
    }

    private fun records(
        caller: Caller,
        table: String,
        clientId: UUID,
    ): List<StoredRecord> =
        store.reader
            .byClients(table, caller.firmId, listOf(clientId))
            .map(store.rows::toModel)
            .sortedBy { it.createdAt }

    private fun keyOf(engagement: StoredRecord): Pair<String, String> =
        engagement.data.path(EngagementPeriods.ENTITY_ID).asText() to engagement.data.path(EngagementPeriods.SERVICE_KEY).asText()

    private fun facts(entity: StoredRecord): EntityFacts =
        EntityFacts(
            entity.data.path("entityKind").asText(),
            entity.data
                .path("vatRegistered")
                .takeIf { it.isBoolean }
                ?.asBoolean(),
            entity.data
                .path("employees")
                .takeIf { it.isInt }
                ?.asInt(),
            entity.status == DORMANT,
        )

    private companion object {
        const val DORMANT = "dormant"
        const val CLOSED = "closed"
    }
}
