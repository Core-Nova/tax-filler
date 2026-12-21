package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.RulesTokenSource
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * `GET /v1/cases/{id}/documents/required`: for a person (the owner or a delegate with `document.read`, decided on the case)
 * with their own token, as before; for a service token (scope `documents:required`, checked by libs/web before the
 * handler, AF57) only on a firm's client's case (403 `firm_case_required` otherwise), with filing-service's own token for
 * tax-engine. Returns the engine's list unchanged.
 */
@Service
class RequiredDocumentsService(
    private val access: CaseAccessService,
    private val cases: CaseRepository,
    private val documents: CaseDocumentsService,
    private val rulesTokens: RulesTokenSource,
) {
    fun required(
        id: UUID,
        principal: Principal,
        bearerToken: String,
    ): JsonNode {
        if (!principal.isClientToken) return documents.required(access.authorize(id, principal, Permission.DOCUMENT_READ), bearerToken)
        val case = cases.find(id) ?: throw NotFoundException(CaseResources.CASE_NOT_FOUND)
        if (!case.isFirmClient) throw ForbiddenException(FIRM_CASE_REQUIRED)
        val token =
            try {
                rulesTokens.token()
            } catch (_: EngineUnavailableException) {
                throw ProblemException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "engine_unavailable",
                    "The document rules are not available right now",
                )
            }
        return documents.required(case, token)
    }

    private companion object {
        const val FIRM_CASE_REQUIRED = "firm_case_required"
    }
}
