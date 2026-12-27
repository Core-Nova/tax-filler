package bg.taxfiller.practice.service

import bg.taxfiller.catalogue.CatalogueService
import bg.taxfiller.catalogue.ServiceCatalogueData
import bg.taxfiller.catalogue.ServiceCatalogues
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.CatalogueView
import bg.taxfiller.practice.model.OfferedService
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.SeededServices
import bg.taxfiller.practice.model.ServiceKind
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.web.NotFoundException
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode

/**
 * The ready-made services of the firm's country (TX04, flag `firm.service_catalogue`, checked before the handler): the
 * list with what the firm already has, and adding the chosen ones to the firm's own catalogue. A service made here is an
 * ordinary record of the firm: it may be renamed, priced and retired; it comes without a fee. The keys are the
 * catalogue's, so engagements, job templates (work-service) and suggestions meet on them.
 */
class ServiceCatalogueLibrary(
    private val core: RecordCore,
    private val commands: RecordCommandService,
    private val catalogues: ServiceCatalogues,
    private val country: String,
) {
    fun list(
        caller: Caller,
        group: String?,
        search: String?,
    ): CatalogueView {
        val data = catalogue()
        if (group != null && data.groups.none { it.key == group }) throw ValidationFailedException("group", "not_found")
        val own = core.transactions.inFirm(caller.firmId) { ownServices(caller, data) }
        val words = search.orEmpty().trim().lowercase()
        val items =
            data.services
                .filter { group == null || it.group == group }
                .filter { words.isEmpty() || matches(it, words) }
                .map { OfferedService(it, own[it.key]) }
        return CatalogueView(data, items)
    }

    fun get(
        caller: Caller,
        key: String,
    ): OfferedService {
        val service = catalogue().service(key) ?: throw NotFoundException()
        return core.transactions.inFirm(caller.firmId) { OfferedService(service, ownService(caller, key)) }
    }

    /** Adds the services of [keys] the firm does not have yet, named in [language]; an unknown key is 400 and nothing is made. */
    fun seed(
        caller: Caller,
        keys: List<String>,
        language: String,
    ): SeededServices {
        val data = catalogue()
        val chosen =
            keys
                .mapIndexed {
                        i,
                        key,
                    ->
                    data.service(key) ?: throw ValidationFailedException("keys[$i]", "not_found")
                }.distinctBy { it.key }
        return core.transactions.inFirm(caller.firmId) {
            val (present, missing) = chosen.partition { ownService(caller, it.key) != null }
            SeededServices(missing.map { commands.createIn(ServiceKind, caller, toRecord(it, language)) }, present.map { it.key })
        }
    }

    fun catalogue(): ServiceCatalogueData = catalogues.of(country) ?: throw NotFoundException()

    /** The firm's own services by key, for the keys of the catalogue; call inside a firm transaction. */
    fun ownServices(
        caller: Caller,
        data: ServiceCatalogueData,
    ): Map<String, StoredRecord> =
        data.services
            .mapNotNull { service ->
                ownService(caller, service.key)?.let { service.key to it }
            }.toMap()

    private fun ownService(
        caller: Caller,
        key: String,
    ): StoredRecord? =
        core.store.reader
            .withField(RecordTables.SERVICE, caller.firmId, ServiceCatalogue.KEY, key)
            .firstOrNull()
            ?.let(core.store.rows::toModel)

    private fun toRecord(
        service: CatalogueService,
        language: String,
    ): ObjectNode {
        val english = language == ENGLISH
        return JsonNodeFactory.instance
            .objectNode()
            .put(ServiceCatalogue.KEY, service.key)
            .put("name", if (english) service.name.en else service.name.bg)
            // a firm's service knows only what comes back by itself; once and event live in the job template (work-service)
            .put(ServiceCatalogue.RECURRENCE, if (service.periodic) service.recurrence else "none")
            .put("description", if (english) service.description.en else service.description.bg)
    }

    private fun matches(
        service: CatalogueService,
        words: String,
    ): Boolean =
        listOf(
            service.key,
            service.name.bg,
            service.name.en,
            service.description.bg,
            service.description.en,
        ).any { words in it.lowercase() }

    companion object {
        const val BULGARIAN = "bg"
        private const val ENGLISH = "en"
    }
}
