package bg.taxfiller.submission.service

import bg.taxfiller.security.Principal
import bg.taxfiller.security.Scopes
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.UnauthorizedException
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Who may touch a preparation: the taxpayer in person, or a delegate with `filing:prepare` for the tax year.
 * Anyone else is told it does not exist (404, never 403). Checked on every request.
 */
@Component
class PreparationAccess {
    fun check(
        principal: Principal,
        preparation: Preparation,
        code: String,
    ): Preparation {
        if (!principal.mayAct(preparation.taxpayerSub.toString(), Scopes.FILING_PREPARE, preparation.taxYear)) throw NotFoundException(code)
        return preparation
    }

    /** The token subject (the taxpayer) as an id; a subject that is not one is not a token of ours. */
    fun subject(principal: Principal): UUID = id(principal.subject)

    /** The audit actor: `act.sub`, else `sub`. */
    fun actor(principal: Principal): UUID = id(principal.auditActor)

    private fun id(value: String): UUID = runCatching { UUID.fromString(value) }.getOrElse { throw UnauthorizedException("invalid_token") }
}
