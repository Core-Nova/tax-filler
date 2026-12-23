package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AppReturnRequest
import bg.taxfiller.identity.model.AppReturn
import bg.taxfiller.identity.model.AppReturnCheck
import bg.taxfiller.identity.service.AppReturnPolicy
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus

/** The return target of a Google step start: null for the web app, or 400 `invalid_return_to` before anything is started. */
internal fun AppReturnPolicy.targetOf(body: AppReturnRequest?): AppReturn? =
    when (val check = check(body?.returnTo, body?.state)) {
        AppReturnCheck.None -> null
        is AppReturnCheck.Valid -> check.target
        AppReturnCheck.Invalid ->
            throw ProblemException(
                HttpStatus.BAD_REQUEST,
                "invalid_return_to",
                "Not a registered return address of the app",
            )
    }
