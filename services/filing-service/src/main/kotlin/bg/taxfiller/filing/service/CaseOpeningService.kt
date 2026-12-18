package bg.taxfiller.filing.service

import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.model.JurisdictionList
import bg.taxfiller.filing.model.JurisdictionSource
import bg.taxfiller.filing.model.NewCase
import bg.taxfiller.filing.model.RegisteredJurisdiction
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.security.Principal
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * Opening a case (CY09): the jurisdiction comes from the request, else the registry's default; it must be listed by
 * tax-engine's registry for the caller and, for a new case, open. The case is pinned to the registry's pack version and
 * currency. An existing case of the taxpayer in that jurisdiction is returned as it is, also in a closed year.
 * Who may is [CaseOpeningAccess]: the taxpayer in person, or (AC06) the custodian of a managed taxpayer, whose new case
 * belongs to the custodian workspace (`tax_case.workspace_id`, sent with `case.created` so billing counts the slot).
 */
@Service
class CaseOpeningService(
    private val cases: CaseRepository,
    private val jurisdictions: JurisdictionSource,
    private val access: CaseOpeningAccess,
) {
    fun open(
        principal: Principal,
        country: String?,
        taxYear: Int?,
        bearerToken: String,
    ): TaxCase {
        val workspace = access.custodianWorkspace(principal)
        val owner = UUID.fromString(principal.subject)
        val requested = country?.uppercase()
        if (requested != null && !COUNTRY.matches(requested)) throw notSupported()
        // both named: an existing case needs no registry call (and stays reachable while tax-engine is down)
        if (requested != null && taxYear != null) {
            cases.currentOf(owner, requested, taxYear)?.let { return existing(principal, workspace, it) }
        }
        val target = resolve(registry(owner, bearerToken), requested, taxYear)
        cases.currentOf(owner, target.country, target.taxYear)?.let { return existing(principal, workspace, it) }
        if (!target.isOpen) {
            throw ConflictException("jurisdiction_not_open", "New returns can no longer be started for this tax year")
        }
        if (workspace != null) access.requireNew(principal, workspace, target, bearerToken)
        return cases.findOrCreate(owner, NewCase.of(target), workspace)
    }

    /** The case that exists; a custodian must be allowed to read it (their workspace holds it). */
    private fun existing(
        principal: Principal,
        workspace: UUID?,
        case: TaxCase,
    ): TaxCase {
        if (workspace != null) access.requireExisting(principal, case)
        return case
    }

    private fun registry(
        owner: UUID,
        bearerToken: String,
    ): JurisdictionList =
        try {
            jurisdictions.list(owner.toString(), bearerToken)
        } catch (_: EngineUnavailableException) {
            // no built-in list to fall back on: nothing was stored, the call can be repeated
            throw ProblemException(HttpStatus.SERVICE_UNAVAILABLE, "engine_unavailable", "The tax years are not available right now")
        }

    /** The registry entry of the requested jurisdiction, filling a missing country or year from the default. */
    private fun resolve(
        registry: JurisdictionList,
        country: String?,
        taxYear: Int?,
    ): RegisteredJurisdiction {
        val cc = country ?: registry.default?.country ?: throw nothingOpen()
        if (!registry.knows(cc)) throw notSupported()
        val year =
            taxYear
                ?: registry.default?.takeIf { it.country == cc }?.taxYear
                ?: registry.newestOpen(cc)?.taxYear
                ?: throw nothingOpen()
        return registry.find(cc, year)
            ?: throw ProblemException(HttpStatus.BAD_REQUEST, "tax_year_not_supported", "This tax year is not supported")
    }

    private fun notSupported() =
        ProblemException(HttpStatus.BAD_REQUEST, "jurisdiction_not_supported", "Returns for this country are not supported")

    private fun nothingOpen() = ConflictException("jurisdiction_not_open", "No tax year is open for new returns")

    private companion object {
        val COUNTRY = Regex("[A-Z]{2}")
    }
}
