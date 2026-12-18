package bg.taxfiller.practice.dto

import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.NotNull
import jakarta.validation.constraints.Size
import java.util.UUID

/** `ContactMatchRequest` (AF14, services only): the firm and an inbound mail sender's address. Never logged. */
data class ContactMatchRequest(
    @field:NotNull val firmId: UUID? = null,
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String? = null,
)

/** One active contact with that address: its client group, its id and the one entity its roles name (null: several or the whole group). */
data class ContactMatchItem(
    val clientId: UUID,
    val contactId: UUID,
    val entityId: UUID?,
)

/** `ContactMatches`: ids only, at most 10. */
data class ContactMatchBody(
    val matches: List<ContactMatchItem>,
)
