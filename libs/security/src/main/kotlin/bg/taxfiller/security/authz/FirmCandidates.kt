package bg.taxfiller.security.authz

/**
 * The relationships a person has to a firm record (AX01; contracts/permissions/README.md, "Firms").
 *
 * - Only a person acting in person (no actor) whose active firm (`ws`) is the record's firm has any; staff roles and
 *   other firms see nothing (`not_found`).
 * - **member**: one candidate per firm role in `ws_roles`, in catalogue order, with that role's bundle. A restricted
 *   client is visible only to the members assigned to it and to roles holding `client.restricted.read`; to everyone else
 *   it does not exist.
 * - **contact**: `contact` in `ws_roles` and portal access to the record's client; the bundle is the contact bundle
 *   narrowed to the rights the firm gave for that client.
 */
internal object FirmCandidates {
    /** The `ws_roles` value of a client's portal contact. */
    const val CONTACT_ROLE = "contact"

    fun of(
        subject: Subject.Person,
        resource: Resource,
        context: DecisionContext,
    ): List<Candidate> {
        if (subject.actor != null || subject.ws == null || subject.ws != resource.firm) return emptyList()
        return members(subject, resource, context) + listOfNotNull(contact(subject, resource, context))
    }

    /** Only the partner role holds [permission] among the firm roles. */
    fun partnerOnly(permission: Permission): Boolean =
        FirmRoleBundles.BY_ROLE.filterValues { it.permissions.contains(permission) }.keys == setOf(FirmRole.PARTNER)

    /** A member or contact deactivated after their token was issued is refused at once. */
    fun inactiveReason(
        subject: Subject.Person,
        context: DecisionContext,
        match: Candidate,
    ): DenyReason? {
        val firm = match.kind == RelationshipKind.MEMBER || match.kind == RelationshipKind.CONTACT
        return if (firm && subject.sub in context.inactiveMembers) DenyReason.MEMBER_INACTIVE else null
    }

    private fun members(
        subject: Subject.Person,
        resource: Resource,
        context: DecisionContext,
    ): List<Candidate> {
        val bundles =
            FirmRole.entries
                .filter { it.key in subject.wsRoles }
                .mapNotNull { FirmRoleBundles.BY_ROLE[it] }
        val assigned = context.restrictedClients[resource.client]
        val hidden =
            assigned != null &&
                subject.sub !in assigned &&
                bundles.none { Permission.CLIENT_RESTRICTED_READ in it.permissions }
        if (hidden) return emptyList()
        return bundles.map { Candidate(RelationshipKind.MEMBER, it.name, it.permissions, it.conditional) }
    }

    private fun contact(
        subject: Subject.Person,
        resource: Resource,
        context: DecisionContext,
    ): Candidate? {
        if (CONTACT_ROLE !in subject.wsRoles || resource.client == null) return null
        val rights = context.portalAccess[subject.sub]?.get(resource.client) ?: return null
        val bundle = Relationships.CONTACT
        return Candidate(RelationshipKind.CONTACT, bundle.name, bundle.permissions intersect rights, emptyMap())
    }
}
