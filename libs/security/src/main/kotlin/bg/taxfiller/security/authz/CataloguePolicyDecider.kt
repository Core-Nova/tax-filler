package bg.taxfiller.security.authz

/**
 * The [PolicyDecider] over the generated permission catalogue. Pure: no I/O, time from the context.
 *
 * Order: (1) the relationships the subject has to the resource (service, owner, delegate, staff roles; on a firm
 * record only member and contact, see [FirmCandidates]), the first one whose bundle holds the permission wins; none at
 * all is `not_found`. (2) No bundle holds it: in-person, staff-role, partner-only or plain missing permission. (3) The
 * conditions of the winning relationship (grant, inactive member, second factor, staff client, conditional bundle
 * entries, locked case). (4) Allow.
 */
class CataloguePolicyDecider : PolicyDecider {
    override fun decide(
        subject: Subject,
        permission: Permission,
        resource: Resource,
        context: DecisionContext,
    ): Decision {
        val candidates = relationshipsOf(subject, resource, context)
        if (candidates.isEmpty()) return Decision.Deny(noRelationshipReason(subject, permission))
        val match =
            candidates.firstOrNull { it.covers(permission) }
                ?: return Decision.Deny(missingPermissionReason(subject, permission, candidates.first()))
        val refused = conditionReason(subject, permission, resource, context, match)
        if (refused != null) return Decision.Deny(refused)
        return Decision.Allow(
            relationship = match.kind,
            bundle = match.bundle,
            needsSecondApprover = match.conditional[permission] == Condition.SECOND_APPROVER,
        )
    }

    private fun relationshipsOf(
        subject: Subject,
        resource: Resource,
        context: DecisionContext,
    ): List<Candidate> =
        when (subject) {
            is Subject.Service -> listOfNotNull(serviceCandidate(subject))
            is Subject.Person ->
                if (resource.firm != null) {
                    FirmCandidates.of(subject, resource, context)
                } else {
                    personCandidates(subject, resource)
                }
        }

    private fun serviceCandidate(subject: Subject.Service): Candidate? {
        val set = ServiceSets.ALL.firstOrNull { it.service == subject.name } ?: return null
        return Candidate(RelationshipKind.SERVICE, set.service, set.permissions, emptyMap())
    }

    private fun personCandidates(
        subject: Subject.Person,
        resource: Resource,
    ): List<Candidate> {
        val ownsRecord = resource.owner != null && subject.sub == resource.owner
        if (subject.actor != null) {
            val grant = subject.grant
            if (!ownsRecord || grant == null) return emptyList()
            return listOf(delegateCandidate(grant))
        }
        val owner = if (ownsRecord) listOf(OWNER_CANDIDATE) else emptyList()
        return owner + staffCandidates(subject)
    }

    private fun delegateCandidate(grant: Grant): Candidate {
        val scoped = grant.scopes.mapNotNull { Relationships.DELEGATE_SCOPES[it] }.toSet()
        val delegate = Relationships.DELEGATE
        return Candidate(RelationshipKind.DELEGATE, delegate.name, delegate.permissions + scoped, delegate.conditional)
    }

    private fun staffCandidates(subject: Subject.Person): List<Candidate> =
        CatalogueRole.entries
            .filter { it.kind == RoleKind.STAFF && it in subject.roles }
            .mapNotNull { RoleBundles.BY_ROLE[it] }
            .map { Candidate(RelationshipKind.STAFF, it.name, it.permissions, it.conditional) }

    private fun noRelationshipReason(
        subject: Subject,
        permission: Permission,
    ): DenyReason =
        if (subject is Subject.Person && permission.audience == Audience.STAFF) {
            DenyReason.STAFF_ROLE_REQUIRED
        } else {
            DenyReason.NOT_FOUND
        }

    private fun missingPermissionReason(
        subject: Subject,
        permission: Permission,
        first: Candidate,
    ): DenyReason {
        if (subject !is Subject.Person) return DenyReason.PERMISSION_MISSING
        val notInPerson = subject.actor != null || first.kind == RelationshipKind.STAFF
        return when {
            permission.inPerson && notInPerson -> DenyReason.OWNER_IN_PERSON_REQUIRED
            permission.audience == Audience.STAFF -> DenyReason.STAFF_ROLE_REQUIRED
            first.kind == RelationshipKind.MEMBER && FirmCandidates.partnerOnly(permission) -> DenyReason.PARTNER_ONLY
            else -> DenyReason.PERMISSION_MISSING
        }
    }

    private fun conditionReason(
        subject: Subject,
        permission: Permission,
        resource: Resource,
        context: DecisionContext,
        match: Candidate,
    ): DenyReason? {
        if (subject is Subject.Person) {
            val personReason =
                grantReason(subject, resource, context, match)
                    ?: FirmCandidates.inactiveReason(subject, context, match)
                    ?: secondFactorReason(subject, match)
                    ?: staffClientReason(subject, match)
                    ?: conditionalReason(subject, permission, resource, match)
            if (personReason != null) return personReason
        }
        return if (permission in WRITE_PERMISSIONS && resource.locked) DenyReason.CASE_LOCKED else null
    }

    private fun grantReason(
        subject: Subject.Person,
        resource: Resource,
        context: DecisionContext,
        match: Candidate,
    ): DenyReason? {
        val grant = subject.grant
        if (match.kind != RelationshipKind.DELEGATE || grant == null) return null
        val expired = grant.expiresAt != null && !context.now.isBefore(grant.expiresAt)
        return when {
            expired || grant.id in context.revokedGrantIds -> DenyReason.GRANT_EXPIRED
            resource.taxYear != null && resource.taxYear !in grant.taxYears -> DenyReason.GRANT_YEAR_MISMATCH
            else -> null
        }
    }

    private fun secondFactorReason(
        subject: Subject.Person,
        match: Candidate,
    ): DenyReason? =
        if (match.kind in SECOND_FACTOR_KINDS && !subject.hasSecondFactor) {
            DenyReason.SECOND_FACTOR_REQUIRED
        } else {
            null
        }

    /** Staff permissions only through a staff client (the admin panel): `azp` must be in [StaffClients.ALL]. */
    private fun staffClientReason(
        subject: Subject.Person,
        match: Candidate,
    ): DenyReason? =
        if (match.kind == RelationshipKind.STAFF && subject.azp !in StaffClients.ALL) {
            DenyReason.STAFF_CLIENT_REQUIRED
        } else {
            null
        }

    private fun conditionalReason(
        subject: Subject.Person,
        permission: Permission,
        resource: Resource,
        match: Candidate,
    ): DenyReason? =
        when (match.conditional[permission]) {
            Condition.BREAK_GLASS -> breakGlassReason(subject, resource)
            Condition.OWN_GRANT ->
                if (resource.id == subject.grant?.id) null else DenyReason.PERMISSION_MISSING
            Condition.SECOND_APPROVER, null -> null
        }

    /** A break-glass session counts only with its ticket and only on records of the user it was opened for. */
    private fun breakGlassReason(
        subject: Subject.Person,
        resource: Resource,
    ): DenyReason? {
        val open = !subject.breakGlassTicket.isNullOrBlank() && !subject.breakGlassSubject.isNullOrBlank()
        return if (open && resource.owner == subject.breakGlassSubject) null else DenyReason.BREAK_GLASS_REQUIRED
    }

    companion object {
        /** Relationships that need a second factor in the session: platform staff and firm members. */
        private val SECOND_FACTOR_KINDS = setOf(RelationshipKind.STAFF, RelationshipKind.MEMBER)

        /** Permissions that change a case; refused once the case is locked (being filed or filed; PV11). */
        val WRITE_PERMISSIONS: Set<Permission> =
            setOf(Permission.CASE_WRITE, Permission.DOCUMENT_UPLOAD, Permission.FILING_PREPARE)

        private val OWNER_CANDIDATE =
            Relationships.OWNER.let {
                Candidate(RelationshipKind.OWNER, it.name, it.permissions, it.conditional)
            }
    }
}
