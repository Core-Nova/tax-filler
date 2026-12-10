package bg.taxfiller.billing.dto

import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import java.util.UUID

// The query parameters of each list (contract `parameters`), bound from the query string. `limit` and `cursor` are
// checked by the service (400 `validation_failed`); `sort` is a field name with `-` in front for descending.

/** `GET /v1/invoices`: `q` matches the start of an invoice number. */
data class InvoiceListParams(
    val status: String? = null,
    val client: UUID? = null,
    val kind: String? = null,
    val period: String? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `GET /v1/extra-work`: `q` matches words of the description. */
data class ExtraWorkListParams(
    val status: String? = null,
    val client: UUID? = null,
    val q: String? = null,
    val sort: String? = null,
    val limit: Int? = null,
    val cursor: String? = null,
)

/** `TransitionRequest`: the target status (one of the record's `actions`) and the fields the move asks for. */
data class TransitionRequest(
    @field:NotBlank @field:Size(max = 40) val to: String? = null,
    val input: Map<String, Any?>? = null,
)
