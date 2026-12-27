package bg.taxfiller.catalogue

import java.io.InputStream

/** The registrations and certificates of each country a deployment knows (TX14). */
fun interface RegistrationCatalogues {
    /** Those of [country] (ISO 3166-1 alpha-2, upper case), or null when there are none. */
    fun of(country: String): RegistrationCatalogueData?
}

/** [RegistrationCatalogues] from `registrations/<CC>.yaml` on the class path, read and checked once per country. */
class ClasspathRegistrationCatalogues(
    open: (String) -> InputStream? = { ClasspathRegistrationCatalogues::class.java.getResourceAsStream(it) },
) : RegistrationCatalogues {
    private val files = CountryFiles("registrations", RegistrationCatalogueData::class.java, RegistrationCheck::problems, open)

    override fun of(country: String): RegistrationCatalogueData? = files.of(country)
}

/** What is wrong with a registrations file, in words for the person who edited it; empty when it may be used. */
internal object RegistrationCheck {
    private val KEY = Regex("^[a-z][a-z0-9_]{1,39}$")
    private const val MAX_TITLE = 200

    fun problems(
        data: RegistrationCatalogueData,
        country: String,
    ): List<String> =
        buildList {
            if (data.country != country) add("country is ${data.country}")
            if (data.version < 1) add("version must be at least 1")
            data.types
                .groupingBy { it.key }
                .eachCount()
                .filterValues { it > 1 }
                .forEach { add("${it.key}: repeated key") }
            data.followUps.filter { !termFits(it.value.term) }.forEach { add("${it.key}: term") }
            data.types.forEach { type -> addAll(typeProblems(type, data.followUps.keys).map { "${type.key}: $it" }) }
        }

    private fun typeProblems(
        type: RegistrationType,
        followUps: Set<String>,
    ): List<String> =
        listOfNotNull(
            "key".takeUnless { KEY.matches(type.key) },
            "group ${type.group}".takeUnless { type.group in RegistrationType.GROUPS },
            "authority ${type.authority}".takeUnless { type.authority in RegistrationType.AUTHORITIES },
            "term".takeUnless { termFits(type.term) },
            "a document's name".takeUnless { type.documents.all { it.name.bg.length <= MAX_TITLE && it.name.en.length <= MAX_TITLE } },
        ) + type.followUps.filter { it !in followUps }.map { "follow-up $it" }

    /** A term counts days or months, one of them and forwards. */
    private fun termFits(term: RegistrationTerm?): Boolean {
        val counts = listOfNotNull(term?.days, term?.months)
        return term == null || (counts.size == 1 && counts.single() > 0)
    }
}
