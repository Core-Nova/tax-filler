package bg.taxfiller.catalogue

import java.math.BigDecimal
import java.time.LocalDate

/** A term counted from a day: [days] or [months]. [rule] is the key of the rule it stands for, [law] its article. */
data class RegistrationTerm(
    val rule: String? = null,
    val days: Int? = null,
    val months: Int? = null,
    val law: String? = null,
    val verify: Boolean = true,
) {
    /** The last day of the term from [day]; a weekend or a holiday is not moved. */
    fun from(day: LocalDate): LocalDate = day.plusMonths((months ?: 0).toLong()).plusDays((days ?: 0).toLong())
}

/** The state fee of an application by the way it is filed, in the catalogue's currency. */
data class RegistrationFee(
    val paper: BigDecimal,
    val electronic: BigDecimal,
    val verify: Boolean = true,
)

/** A document of an application; [type] is its key in the document catalogue, when it has one. */
data class RegistrationDocument(
    val name: CatalogueText,
    val type: String? = null,
    val notarised: Boolean = false,
    val optional: Boolean = false,
)

/** Work after the entry; [serviceKey] null: the type's own service. */
data class RegistrationFollowUp(
    val name: CatalogueText,
    val serviceKey: String? = null,
    val term: RegistrationTerm? = null,
)

/** One kind of registration or certificate, as its file describes it. */
data class RegistrationType(
    val key: String,
    val group: String,
    val name: CatalogueText,
    val authority: String,
    val serviceKey: String,
    val event: CatalogueText,
    val documents: List<RegistrationDocument>,
    val followUps: List<String>,
    val form: String? = null,
    /** The company or trader does not exist yet: a record needs no entity. */
    val newEntity: Boolean = false,
    val term: RegistrationTerm? = null,
    val fee: RegistrationFee? = null,
    val answerDays: Int? = null,
    val note: CatalogueText? = null,
    val checks: List<CatalogueText> = emptyList(),
) {
    companion object {
        val GROUPS = setOf("registration", "certificate")
        val AUTHORITIES = setOf("registry_agency", "nra", "nssi")
    }
}

/** The registrations and certificates of one country (TX14), as versioned data. */
data class RegistrationCatalogueData(
    val country: String,
    val version: Int,
    val verify: Boolean,
    val currency: String,
    val followUps: Map<String, RegistrationFollowUp>,
    val types: List<RegistrationType>,
) {
    private val byKey = types.associateBy { it.key }

    fun type(key: String): RegistrationType? = byKey[key]
}
