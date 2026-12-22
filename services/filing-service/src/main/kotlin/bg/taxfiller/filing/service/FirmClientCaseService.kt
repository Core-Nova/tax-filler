package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.FirmClientCase
import bg.taxfiller.filing.model.FirmGrantSource
import bg.taxfiller.filing.model.GrantsUnavailableException
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.PortalContacts
import bg.taxfiller.filing.model.RegisteredJurisdiction
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.FirmCaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.security.authz.Resource
import bg.taxfiller.security.authz.ResourceTypes
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Opening the case of a firm's client (AF57, `POST /v1/cases/firm-client`): her own case, in person (`case.manage` on her
 * account, as `POST /v1/cases`), for a firm she gave a live firm grant for the year (AX04, asked of identity-service with
 * her token). Behind flag `portal.questionnaire` (404 while off) and only with `privacy.taxpayer_keys` on for her
 * (503 `keys_unavailable`): its answers are sealed with her data key. One case per taxpayer, country and year: an
 * existing one is 409 `case_exists` with its id, nothing changed. The client group must be hers: her own account an active
 * portal contact of `clientId` at `firmId` ([PortalContacts], filing's copy of practice's portal access), else 403
 * `not_client_contact`, so she cannot attach her case to another client group of the firm or of another firm.
 */
@Service
@Suppress("LongParameterList") // constructor injection of the collaborators of one flow
class FirmClientCaseService(
    private val cases: CaseRepository,
    private val firmCases: FirmCaseRepository,
    private val jurisdictions: JurisdictionSource,
    private val grants: FirmGrantSource,
    private val guard: PermissionGuard,
    private val flags: FeatureFlags,
    private val contacts: PortalContacts,
) {
    fun open(
        principal: Principal,
        request: FirmClientCase,
        bearerToken: String,
    ): TaxCase {
        if (!flags.enabled(FeatureFlags.QUESTIONNAIRE, principal.subject)) throw notFound()
        guard.require(principal, Permission.CASE_MANAGE, Resource(ResourceTypes.ACCOUNT, principal.subject, owner = principal.subject))
        if (!flags.enabled(FeatureFlags.TAXPAYER_KEYS, principal.subject)) {
            throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "keys_unavailable", "Your answers cannot be protected right now")
        }
        val owner = UUID.fromString(principal.subject)
        cases.currentOf(owner, request.country, request.taxYear)?.let { throw caseExists(it) }
        if (!contacts.isActiveContact(owner, request.firmId, request.clientId)) {
            throw ProblemException(HttpStatus.FORBIDDEN, "not_client_contact", "You are not a client of this firm")
        }
        val target = jurisdiction(owner, request, bearerToken)
        if (!hasGrant(request, bearerToken)) {
            throw ProblemException(HttpStatus.CONFLICT, "grant_required", "Share this year with the firm first")
        }
        return firmCases.create(owner, NewCase.of(target), request)
            ?: throw caseExists(cases.currentOf(owner, request.country, request.taxYear)!!)
    }

    private fun jurisdiction(
        owner: UUID,
        request: FirmClientCase,
        bearerToken: String,
    ): RegisteredJurisdiction {
        val registry =
            try {
                jurisdictions.list(owner.toString(), bearerToken)
            } catch (_: EngineUnavailableException) {
                throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "The tax years are not available right now")
            }
        val target =
            registry.find(request.country, request.taxYear)
                ?: throw ProblemException(HttpStatus.BAD_REQUEST, "tax_year_not_supported", "This tax year is not supported")
        if (!target.isOpen) {
            throw ProblemException(
                HttpStatus.CONFLICT,
                "jurisdiction_not_open",
                "New returns can no longer be started for this tax year",
            )
        }
        return target
    }

    private fun hasGrant(
        request: FirmClientCase,
        bearerToken: String,
    ): Boolean =
        try {
            grants.hasLiveFirmGrant(request.firmId, request.taxYear, request.country, bearerToken)
        } catch (_: GrantsUnavailableException) {
            throw ProblemException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "grants_unavailable",
                "Sharing with the firm cannot be checked right now",
            )
        }

    private fun caseExists(case: TaxCase) =
        ProblemException(
            HttpStatus.CONFLICT,
            "case_exists",
            "You already have a return for this year",
            extensions = mapOf("caseId" to case.id.toString()),
        )

    private fun notFound() = ProblemException(HttpStatus.NOT_FOUND, "not_found", "Not found")
}
