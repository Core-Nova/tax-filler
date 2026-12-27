package bg.taxfiller.practice.model

import bg.taxfiller.catalogue.CatalogueService
import bg.taxfiller.catalogue.ServiceCatalogueData
import bg.taxfiller.catalogue.SuggestRule
import java.util.UUID

/** A catalogue service and the firm's own service with the same key, if any. */
data class OfferedService(
    val service: CatalogueService,
    val own: StoredRecord?,
)

/** The filtered catalogue as the firm sees it. */
data class CatalogueView(
    val data: ServiceCatalogueData,
    val items: List<OfferedService>,
)

/** What a seed did: the services made, and the keys the firm had already (live or retired). */
data class SeededServices(
    val created: List<StoredRecord>,
    val skipped: List<String>,
)

/** The facts of one entity the suggestions read; null: nobody entered it. */
data class EntityFacts(
    val kind: String,
    val vatRegistered: Boolean?,
    val employees: Int?,
    val dormant: Boolean,
)

/** A service proposed for [entityId]; [own] is the firm's service with that key, if it has one. */
data class Suggestion(
    val service: CatalogueService,
    val rule: SuggestRule,
    val entityId: UUID,
    val own: StoredRecord?,
)

/** The suggestions of a client, and per entity the facts that are not known and would decide more. */
data class ClientSuggestions(
    val items: List<Suggestion>,
    val missing: List<Pair<UUID, String>>,
)
