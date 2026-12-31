package bg.taxfiller.filing.controller

import bg.taxfiller.filing.service.DraftDeletionService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.DecidedInService
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The taxpayer deletes one draft return (V49). */
@RestController
class CaseDeletionController(
    private val drafts: DraftDeletionService,
) {
    @DeleteMapping("/cases/{id}")
    @DecidedInService("case.manage", reason = "the taxpayer in person, decided in the transaction of the deletion")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(
        @PathVariable id: UUID,
        @RequestHeader(name = "If-Match", required = false) ifMatch: String?,
        principal: Principal,
    ) {
        drafts.delete(id, ifMatch?.let(::versionOf), principal)
    }

    /** An unreadable `If-Match` matches no version: a deletion is not run on a guess. */
    private fun versionOf(ifMatch: String): Int = ifMatch.trim('"').toIntOrNull() ?: NO_VERSION

    private companion object {
        const val NO_VERSION = -1
    }
}
