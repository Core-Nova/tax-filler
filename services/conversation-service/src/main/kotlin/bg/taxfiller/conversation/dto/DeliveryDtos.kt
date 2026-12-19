package bg.taxfiller.conversation.dto

import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant

/**
 * `DeliveryEventBatch`: the provider-neutral body of `POST /v1/inbound/delivery-events` (AX08). A vendor's own format
 * is mapped to this by its adapter. Ids, codes and times only: never an address or a diagnostic text.
 */
data class DeliveryEventBatch(
    @field:NotEmpty @field:Size(max = 100) @field:Valid val events: List<DeliveryEventItem>? = null,
)

/** `DeliveryEvent`: one provider event about one sent message. */
data class DeliveryEventItem(
    /** The provider's id of the event; a repeat changes nothing. */
    @field:NotBlank @field:Size(max = 200) val eventId: String? = null,
    /** The message id the mail sender answered at send time (SMTP: the `Message-ID` this service set). */
    @field:NotBlank @field:Size(max = 300) val messageId: String? = null,
    @field:NotNull @field:Pattern(regexp = "delivered|bounced|opened") val type: String? = null,
    @field:NotNull val occurredAt: Instant? = null,
    /** Required for `bounced`: `hard`, `soft` or `blocked`. */
    @field:Pattern(regexp = "hard|soft|blocked") val bounceClass: String? = null,
)
