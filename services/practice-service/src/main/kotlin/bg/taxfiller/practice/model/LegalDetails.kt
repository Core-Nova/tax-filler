package bg.taxfiller.practice.model

import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant

/**
 * Who a firm is in law (V45), once per firm: what a power of attorney names as the authorised party, what a consumer must
 * be told about the trader (V44) and what a public page must show. [version] 0 is a firm that set nothing yet.
 */
data class FirmLegalDetails(
    val name: String?,
    val seat: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    /** The register and the number in it, as the firm writes it (the Commercial Register and its EIK). */
    val registerEntry: String?,
    /** Null: the firm has not said. */
    val vatRegistered: Boolean?,
    val vatNumber: String?,
    val version: Int = 0,
    val updatedAt: Instant? = null,
) {
    /** The contract names of what is still missing; a VAT number only when registered. */
    fun missing(): List<String> =
        listOfNotNull(
            "name".takeIf { name.isNullOrBlank() },
            "seat".takeIf { seat.isNullOrBlank() },
            "address".takeIf { address.isNullOrBlank() },
            "phone".takeIf { phone.isNullOrBlank() },
            "email".takeIf { email.isNullOrBlank() },
            "registerEntry".takeIf { registerEntry.isNullOrBlank() },
            "vatRegistered".takeIf { vatRegistered == null },
            "vatNumber".takeIf { vatRegistered == true && vatNumber.isNullOrBlank() },
        )

    val complete: Boolean get() = missing().isEmpty()

    companion object {
        val NONE = FirmLegalDetails(null, null, null, null, null, null, null, null)
    }
}

/** 409 `firm_details_incomplete`: the step names the firm in law, and [missing] of its legal details are not set. */
class FirmDetailsIncompleteException(
    missing: List<String>,
) : ProblemException(
        HttpStatus.CONFLICT,
        "firm_details_incomplete",
        "Fill in the firm's legal details first",
        extensions = mapOf("missing" to missing),
    )
