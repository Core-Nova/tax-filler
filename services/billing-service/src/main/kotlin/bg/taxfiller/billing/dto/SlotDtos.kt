package bg.taxfiller.billing.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min

/** A workspace's client slots for one season; [held] only when a taxpayer was asked about. */
@JsonInclude(JsonInclude.Include.NON_NULL)
data class SlotsData(
    val season: Int,
    val used: Int,
    val limit: Int,
    val held: Boolean? = null,
)

/** The body of the staff call that sets the number of slots bought. */
data class SlotEntitlementRequest(
    @field:Min(0) @field:Max(MAX_SLOTS) val count: Int,
) {
    companion object {
        const val MAX_SLOTS = 100_000L
    }
}
