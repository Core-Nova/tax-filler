package bg.taxfiller.jurisdictions.bg.print

import com.fasterxml.jackson.databind.JsonNode
import java.math.BigDecimal

/**
 * The spouse of the young-family relief as filing-service shows it (Appendix 10 Part V т. 3 and т. 6): names, personal
 * number (whole for the owner in person, masked with `*` otherwise) and who signed the mortgage contract (`self`,
 * `spouse` or `both`). Personal data: never stored, never logged.
 */
data class DeclaredSpouse(
    val firstName: String?,
    val middleName: String?,
    val lastName: String?,
    val personalId: String?,
    val loanSignedBy: String?,
)

/** The address of the repaired home (Appendix 10 Part VIII т. 3.1 to 3.5). Never stored, never logged. */
data class DeclaredHome(
    val region: String?,
    val municipality: String?,
    val settlement: String?,
    val postcode: String?,
    val street: String?,
)

/**
 * The personal data Appendix 10 asks for beyond the engine's rows, at [caseVersion]: read from filing-service's details
 * with the caller's token on every download and only printed when [caseVersion] is the preparation's own. Never part of
 * the stored snapshot.
 */
data class ReliefParties(
    val caseVersion: Int,
    val spouse: DeclaredSpouse?,
    val home: DeclaredHome?,
)

/** Which of the two Appendix 10 blocks the stored computation makes necessary: Part V (spouse) and Part VIII (address). */
data class PartiesNeeded(
    val spouse: Boolean,
    val home: Boolean,
) {
    val any: Boolean get() = spouse || home

    companion object {
        private const val APPENDIX_10 = "10"

        /** The young-family relief (`mortgage_interest`) and the home repair (`home_repair`) claimed in an Appendix 10 return. */
        fun of(computation: JsonNode?): PartiesNeeded {
            val hasAppendix = computation?.get("appendices")?.any { it.asText() == APPENDIX_10 } ?: false
            if (!hasAppendix) return PartiesNeeded(spouse = false, home = false)
            return PartiesNeeded(spouse = claimed(computation, "mortgage_interest"), home = claimed(computation, "home_repair"))
        }

        private fun claimed(
            computation: JsonNode?,
            key: String,
        ): Boolean {
            val relief = computation?.get("reliefs")?.firstOrNull { it.path("key").asText() == key } ?: return false
            return listOf("claimed", "allowed").any { positive(relief.path(it).asText()) }
        }

        private fun positive(text: String): Boolean = text.toBigDecimalOrNull()?.let { it > BigDecimal.ZERO } ?: false
    }
}
