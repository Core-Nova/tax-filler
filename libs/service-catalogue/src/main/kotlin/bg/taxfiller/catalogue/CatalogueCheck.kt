package bg.taxfiller.catalogue

/** What is wrong with a catalogue file, in words for the person who edited it; empty when it may be used. */
internal object CatalogueCheck {
    private val KEY = Regex("^[a-z][a-z0-9_]{1,39}$")
    private const val MAX_NAME = 120
    private const val MAX_DESCRIPTION = 500
    private const val MAX_STEP = 200
    private const val MAX_STEPS = 50
    private const val MAX_DAYS = 366

    fun problems(
        data: ServiceCatalogueData,
        country: String,
    ): List<String> {
        val groups = data.groups.map { it.key }.toSet()
        val repeated =
            data.services
                .groupingBy { it.key }
                .eachCount()
                .filterValues { it > 1 }
                .keys
        return buildList {
            if (data.country != country) add("country is ${data.country}")
            if (data.version < 1) add("version must be at least 1")
            repeated.forEach { add("$it: repeated key") }
            data.services.forEach { service ->
                addAll((shapeProblems(service) + referenceProblems(service, groups, data.documents.keys)).map { "${service.key}: $it" })
            }
        }
    }

    private fun shapeProblems(service: CatalogueService): List<String> =
        listOfNotNull(
            "key".takeUnless { KEY.matches(service.key) },
            "name".takeUnless { fits(service.name, MAX_NAME) },
            "description".takeUnless { fits(service.description, MAX_DESCRIPTION) },
            "steps".takeUnless { service.steps.size in 1..MAX_STEPS && service.steps.all { fits(it, MAX_STEP) } },
            "a repeated step".takeUnless {
                service.steps
                    .map { it.bg }
                    .distinct()
                    .size == service.steps.size
            },
            "dueDays".takeUnless { service.dueDays in 0..MAX_DAYS },
            "leadDays".takeUnless { if (service.periodic) service.leadDays in 1..MAX_DAYS else service.leadDays == null },
        )

    private fun referenceProblems(
        service: CatalogueService,
        groups: Set<String>,
        documents: Set<String>,
    ): List<String> =
        listOfNotNull(
            "group ${service.group}".takeUnless { service.group in groups },
            "recurrence ${service.recurrence}".takeUnless { service.recurrence in CatalogueService.RECURRENCES },
            "preparedBy ${service.preparedBy}".takeUnless { service.preparedBy in CatalogueService.PREPARERS },
            "review ${service.review}".takeUnless { service.review in CatalogueService.REVIEWS },
            "buyers".takeUnless { service.buyers.isNotEmpty() && CatalogueService.BUYERS.containsAll(service.buyers) },
            "dueRule not among deadlines".takeUnless { service.dueRule == null || service.dueRule in service.deadlines },
        ) + service.documents.filter { it !in documents }.map { "document $it" }

    private fun fits(
        text: CatalogueText,
        max: Int,
    ): Boolean = listOf(text.bg, text.en).all { it.isNotBlank() && it.length <= max }

    private operator fun IntRange.contains(value: Int?): Boolean = value != null && value >= first && value <= last
}
