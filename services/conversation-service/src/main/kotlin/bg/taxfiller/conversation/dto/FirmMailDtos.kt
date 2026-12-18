package bg.taxfiller.conversation.dto

import com.fasterxml.jackson.annotation.JsonInclude
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import java.time.Instant
import java.util.UUID

/**
 * `FirmMailSettingsInput` (AF14): the local part of the firm address on our domain, the name shown as the sender (the
 * firm's, never a person's), the mailbox incoming mail lands in, and optionally the firm's own domain and the local
 * part used there. Values are lower case.
 */
data class FirmMailSettingsInput(
    @field:NotBlank @field:Pattern(regexp = "^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$") val localPart: String? = null,
    @field:NotBlank @field:Size(max = 80) val displayName: String? = null,
    val mailboxId: UUID? = null,
    @field:Size(
        max = 253,
    ) @field:Pattern(regexp = "^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}$") val customDomain: String? = null,
    @field:Size(max = 64) @field:Pattern(regexp = "^[a-z0-9._-]{1,64}$") val customLocalPart: String? = null,
)

/** One DNS record of `FirmMailSettings.records`: what it is for (`spf`, `dkim`, `dmarc`), type, name, value and whether the last check found it. */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class DomainRecordBody(
    val purpose: String,
    val type: String,
    val name: String,
    val value: String,
    val found: Boolean?,
)

/**
 * `FirmMailSettings`: [configured] false (and the rest null) until a partner sets the address. [address] is where
 * clients and forwarding send mail; [fromAddress] is what replies go out from (the custom domain's once it is verified).
 */
@JsonInclude(JsonInclude.Include.ALWAYS)
data class FirmMailSettingsBody(
    val configured: Boolean,
    val localPart: String?,
    val displayName: String?,
    val address: String?,
    val fromAddress: String?,
    val mailboxId: UUID?,
    val customDomain: String?,
    val customLocalPart: String?,
    val domainStatus: String,
    val records: List<DomainRecordBody>,
    val checkedAt: Instant?,
    val verifiedAt: Instant?,
    val updatedAt: Instant?,
)
