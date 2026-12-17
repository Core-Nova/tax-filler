package bg.taxfiller.security.authz

import bg.taxfiller.security.Principal
import bg.taxfiller.security.WorkspaceClaims
import bg.taxfiller.security.WorkspaceMembership

/**
 * Turns a verified token ([Principal]) into the [Subject] the [PolicyDecider] reads, so every service builds it alike.
 *
 * - A client-credentials token (no actor, no roles, `sub` = `azp`) whose client id is the `clientId` of a catalogue
 *   service set is that [Subject.Service]. No such client is registered yet, so today every token is a person.
 * - Any other token is a [Subject.Person]. With an actor (`act.sub`) and a `delegation_id` it carries a [Grant] built
 *   from `delegation_id`, `scope`, `tax_years`, `grant_exp` and `countries`; a missing `grant_exp` is an open grant,
 *   missing `countries` the default ([Grant.DEFAULT_COUNTRIES]). An actor
 *   without `delegation_id` (identity-service always sets it on an exchanged token) has no grant, so the decider
 *   answers `not_found` for every record.
 * - A missing `amr` is an empty set: no second factor.
 * - A `bg` claim (break-glass session, PV13) gives the ticket and the user it was opened for.
 * - `tier` is the acting person's tier (`act.tier` on an exchanged token), read by the `tierAccountant` condition.
 * - `ws` is passed as the token has it. Before a service decides workspace or custodian records it must keep `ws`
 *   only when `WorkspaceClaims.verified` confirms it (see [ofVerified]).
 */
object Subjects {
    fun of(principal: Principal): Subject = serviceOf(principal) ?: personOf(principal)

    /**
     * As [of], but a `ws` without `ws_roles` (an own or custodian workspace, AC03/AC05) is kept only when [membership]
     * confirms the acting person belongs to it; a firm `ws` (with `ws_roles`) is left to the firm rules
     * (`FirmFacts.inactiveMembers`).
     */
    fun ofVerified(
        principal: Principal,
        membership: WorkspaceMembership,
    ): Subject {
        val subject = of(principal)
        if (subject !is Subject.Person || subject.ws == null || subject.wsRoles.isNotEmpty()) return subject
        return subject.copy(ws = WorkspaceClaims.verified(principal, membership)?.toString())
    }

    private fun serviceOf(principal: Principal): Subject.Service? {
        val client = principal.azp ?: return null
        if (principal.actor != null || principal.roles.isNotEmpty() || principal.subject != client) return null
        val set = ServiceSets.ALL.firstOrNull { it.clientId == client } ?: return null
        return Subject.Service(set.service)
    }

    private fun personOf(principal: Principal): Subject.Person =
        Subject.Person(
            sub = principal.subject,
            actor = principal.actor,
            roles = principal.roles,
            grant = principal.delegationId?.takeIf { principal.actor != null }?.let { grantOf(principal, it) },
            amr = principal.amr,
            azp = principal.azp,
            breakGlassTicket = principal.breakGlass?.ticket,
            breakGlassSubject = principal.breakGlass?.subject,
            ws = principal.ws,
            wsRoles = principal.wsRoles,
            tier = principal.tier,
        )

    private fun grantOf(
        principal: Principal,
        id: String,
    ): Grant =
        Grant(
            id = id,
            scopes = principal.scopes,
            taxYears = principal.taxYears,
            expiresAt = principal.grantExpiresAt,
            countries = principal.countries.ifEmpty { Grant.DEFAULT_COUNTRIES },
        )
}
