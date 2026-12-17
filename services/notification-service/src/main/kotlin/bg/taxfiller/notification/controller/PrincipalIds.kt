package bg.taxfiller.notification.controller

import bg.taxfiller.security.FirmClaims
import bg.taxfiller.security.Principal
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/** The account of the token (`sub`); a token that is not an account id reaches nothing (404). */
internal fun accountOf(principal: Principal): UUID =
    runCatching { UUID.fromString(principal.subject) }.getOrNull() ?: throw NotFoundException()

/** The firm of the token (`ws`), null when the caller has no active firm. The firm is never taken from a request. */
internal fun firmOrNull(principal: Principal): UUID? = FirmClaims.firmOrNull(principal)

/** The active firm of the token; 404 when the caller has none. */
internal fun firmOf(principal: Principal): UUID = firmOrNull(principal) ?: throw NotFoundException()
