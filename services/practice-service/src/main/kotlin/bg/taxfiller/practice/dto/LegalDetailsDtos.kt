package bg.taxfiller.practice.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

/** One line of text: no line break or other control character, so a value cannot add lines to a legal text. */
const val ONE_LINE = "^[^\\p{Cntrl}\\u2028\\u2029]*$"

/** `FirmLegalDetailsUpdate` (V45): every value is replaced; null or absent clears one. */
data class FirmLegalDetailsUpdateRequest(
    @field:Size(max = 160) @field:Pattern(regexp = ONE_LINE) val name: String? = null,
    @field:Size(max = 120) @field:Pattern(regexp = ONE_LINE) val seat: String? = null,
    @field:Size(max = 300) @field:Pattern(regexp = ONE_LINE) val address: String? = null,
    @field:Size(max = 30) @field:Pattern(regexp = "^[0-9+()/ .-]*$") val phone: String? = null,
    @field:Size(max = 254) @field:Email val email: String? = null,
    @field:Size(max = 160) @field:Pattern(regexp = ONE_LINE) val registerEntry: String? = null,
    val vatRegistered: Boolean? = null,
    @field:Pattern(regexp = "^[A-Z]{2}[0-9A-Z]{2,12}$") val vatNumber: String? = null,
)

/** `FirmLegalDetails` (V45): what the firm set, and [missing], the names of what is still to fill in ([complete]: none). */
data class FirmLegalDetailsBody(
    val name: String?,
    val seat: String?,
    val address: String?,
    val phone: String?,
    val email: String?,
    val registerEntry: String?,
    val vatRegistered: Boolean?,
    val vatNumber: String?,
    val complete: Boolean,
    val missing: List<String>,
    val version: Int,
    val updatedAt: Instant?,
)
