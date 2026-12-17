package bg.taxfiller.security.authz

/**
 * The [PolicyDecider] over the generated permission catalogue. Pure: no I/O, time from the context.
 *
 * Order: (1) the relationships the subject has to the resource (service, owner, delegate or custodian, workspace, staff
 * roles, everyone; on a firm record only member and contact, see [FirmCandidates] and [WorkspaceCandidates]), the first
 * one whose bundle holds the permission wins; none at all is `not_found`. (2) No bundle holds it: in-person, staff-role,
 * tier, partner-only or plain missing permission. (3) The conditions of the winning relationship (grant, inactive
 * member, workspace, second factor, staff client, open jurisdiction, conditional bundle entries, locked case). (4) Allow.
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
        val everyone = listOfNotNull(WorkspaceCandidates.everyone(resource))
        if (subject.actor != null) {
            val grant = subject.grant
            val acting = if (ownsRecord && grant != null) delegateCandidate(grant) else WorkspaceCandidates.custodian(subject, resource)
            return listOfNotNull(acting) + everyone
        }
        val owner = if (ownsRecord) listOf(OWNER_CANDIDATE) else emptyList()
        return owner + listOfNotNull(WorkspaceCandidates.workspace(subject, resource)) + staffCandidates(subject) + everyone
    }

    /**
     * The delegate's bundle: what its grant scopes map to, plus its conditional entries; a conditional entry for a
     * permission a scope maps to (`case.create`, scope `case:create`) counts only when the grant has that scope.
     */
    private fun delegateCandidate(grant: Grant): Candidate {
        val scoped = grant.scopes.mapNotNull { Relationships.DELEGATE_SCOPES[it] }.toSet()
        val scopeTargets = Relationships.DELEGATE_SCOPES.values.toSet()
        val delegate = Relationships.DELEGATE
        val conditional = delegate.conditional.filterKeys { it !in scopeTargets || it in scoped }
        return Candidate(RelationshipKind.DELEGATE, delegate.name, delegate.permissions + scoped, conditional)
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
        when {
            subject is Subject.Person && permission.audience == Audience.STAFF -> DenyReason.STAFF_ROLE_REQUIRED
            WorkspaceCandidates.tierRequired(subject, permission) -> DenyReason.TIER_REQUIRED
            else -> DenyReason.NOT_FOUND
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
            first.kind != RelationshipKind.STAFF && WorkspaceCandidates.tierRequired(subject, permission) ->
                DenyReason.TIER_REQUIRED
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
                    ?: WorkspaceCandidates.mismatchReason(subject, resource, match)
                    ?: secondFactorReason(subject, match)
                    ?: staffClientReason(subject, match)
                    ?: WorkspaceCandidates.jurisdictionReason(permission, resource, match)
                    ?: conditionalReason(subject, permission, resource, context, match)
            if (personReason != null) return personReason
        }
        val jurisdiction = WorkspaceCandidates.jurisdictionReason(permission, resource, match)
        if (jurisdiction != null) return jurisdiction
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
            resource.country != null && resource.country !in grant.countries -> DenyReason.GRANT_COUNTRY_MISMATCH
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
        context: DecisionContext,
        match: Candidate,
    ): DenyReason? =
        when (val condition = match.conditional[permission]) {
            Condition.BREAK_GLASS -> breakGlassReason(subject, resource)
            Condition.OWN_GRANT ->
                if (resource.id == subject.grant?.id) null else DenyReason.PERMISSION_MISSING
            Condition.TIER_ACCOUNTANT, Condition.SLOT_AVAILABLE -> WorkspaceCandidates.conditionReason(condition, subject, context)
            Condition.SECOND_APPROVER, Condition.JURISDICTION_OPEN, null -> null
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
