package bg.taxfiller.catalogue

/** A text in the two languages of the product. */
data class CatalogueText(
    val bg: String,
    val en: String,
)

/** A named group of services, in the order they are shown. */
data class CatalogueGroup(
    val key: String,
    val name: CatalogueText,
)

/** A document type a service asks the client for: its name and the firm-file [kind] a file of it is stored as. */
data class CatalogueDocument(
    val bg: String,
    val en: String,
    val kind: String,
) {
    val name: CatalogueText get() = CatalogueText(bg, en)
}

/** A task a job template gets beside its checklist, due [daysBefore] its job by the service's recurrence. */
data class CatalogueTask(
    val name: CatalogueText,
    val daysBefore: Map<String, Int>,
)

/** The standard tasks: asking for the documents, the two kinds of review and the client's approval. */
data class CatalogueTasks(
    val documents: CatalogueTask,
    val review: CatalogueTask,
    val partner: CatalogueTask,
    val client: CatalogueTask,
)

/**
 * The facts of an entity under which a service is proposed: its [kinds] (empty: any), registered for VAT, with employees,
 * dormant. A condition left out asks nothing, except [dormant]: only a service that names it is proposed to a dormant one.
 */
data class SuggestRule(
    val kinds: List<String> = emptyList(),
    val vatRegistered: Boolean? = null,
    val employees: Boolean? = null,
    val dormant: Boolean = false,
    val reason: CatalogueText,
)

/** One service of the catalogue; the meaning of every field is at the top of the country's YAML file. */
data class CatalogueService(
    val key: String,
    val name: CatalogueText,
    val group: String,
    val description: CatalogueText,
    val buyers: List<String>,
    val recurrence: String,
    val documents: List<String>,
    val deadlines: List<String>,
    val dueRule: String? = null,
    val dueDays: Int,
    val leadDays: Int? = null,
    val preparedBy: String,
    val review: String,
    val clientApproves: Boolean,
    val records: List<String>,
    val verify: Boolean,
    val verifyNote: CatalogueText? = null,
    val suggest: SuggestRule? = null,
    val steps: List<CatalogueText>,
) {
    /** Whether its work comes back by itself (monthly, quarterly, yearly); else a job is started on a date. */
    val periodic: Boolean get() = recurrence in PERIODIC

    companion object {
        const val ONCE = "once"
        const val EVENT = "event"
        const val REVIEW_NONE = "none"
        const val REVIEW_PARTNER = "partner"
        val PERIODIC = setOf("monthly", "quarterly", "yearly")
        val RECURRENCES = PERIODIC + setOf(ONCE, EVENT)
        val PREPARERS = setOf("assistant", "accountant", "partner", "reception")
        val REVIEWS = setOf(REVIEW_NONE, "second_person", "accountant", REVIEW_PARTNER)
        val BUYERS = setOf("person", "sole_trader", "company", "association")
    }
}

/** The service catalogue of one country at one [version]. */
data class ServiceCatalogueData(
    val country: String,
    val version: Int,
    val verify: Boolean,
    val groups: List<CatalogueGroup>,
    val tasks: CatalogueTasks,
    val documents: Map<String, CatalogueDocument>,
    val services: List<CatalogueService>,
) {
    private val byKey = services.associateBy { it.key }

    fun service(key: String): CatalogueService? = byKey[key]

    /** The standard tasks [service] needs: only what its documents, review rule and client approval ask for. */
    fun tasksOf(service: CatalogueService): List<CatalogueTask> =
        listOfNotNull(
            tasks.documents.takeIf { service.documents.isNotEmpty() },
            when (service.review) {
                CatalogueService.REVIEW_NONE -> null
                CatalogueService.REVIEW_PARTNER -> tasks.partner
                else -> tasks.review
            },
            tasks.client.takeIf { service.clientApproves },
        )
}
