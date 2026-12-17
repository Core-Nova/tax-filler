package bg.taxfiller.security.authz

/**
 * The accountant-workspace side of the decision (AC04; contracts/permissions/README.md, "Workspaces and custody").
 *
 * - **custodian**: an exchanged token without a grant (`act.sub` set, no `delegation_id`) whose `sub` is the record's
 *   taxpayer and whose record is held by a workspace (`Resource.workspace`). A token naming another workspace in `ws` is
 *   refused with `workspace_mismatch`.
 * - **workspace**: a person in person whose `ws` (without `ws_roles`, so their own workspace, never a firm) is the
 *   workspace that holds the record.
 * - **everyone**: any person, only on reference-data records ([EVERYONE_TYPES]: jurisdiction packs) with no owner, firm
 *   or workspace. Never on a case, document or account record, even one whose owner is missing (that is `not_found`).
 *
 * The facts come from the caller: the tier from the token, slot counts and the jurisdiction's status from the service.
 */
internal object WorkspaceCandidates {
    /** Permissions refused on a closed jurisdiction for every relationship but staff (admins read draft packs). */
    val JURISDICTION_PERMISSIONS: Set<Permission> = setOf(Permission.CASE_CREATE, Permission.JURISDICTION_PACK_READ)

    /** Resource types that are platform reference data, the only records the everyone relationship applies to. */
    val EVERYONE_TYPES: Set<String> = setOf("jurisdiction_pack")

    /** The custodian candidate of an exchanged token without a grant, or null. */
    fun custodian(
        subject: Subject.Person,
        resource: Resource,
    ): Candidate? {
        val ownsRecord = resource.owner != null && subject.sub == resource.owner
        if (subject.actor == null || subject.grant != null || subject.ws == null) return null
        if (!ownsRecord || resource.workspace == null) return null
        return candidate(RelationshipKind.CUSTODIAN, Relationships.CUSTODIAN)
    }

    /** The workspace candidate of a person in person in their own workspace, or null. */
    fun workspace(
        subject: Subject.Person,
        resource: Resource,
    ): Candidate? {
        val own = subject.ws != null && subject.wsRoles.isEmpty() && subject.ws == resource.workspace
        return if (subject.actor == null && own) candidate(RelationshipKind.WORKSPACE, Relationships.WORKSPACE) else null
    }

    /** The everyone candidate on a reference-data record (a jurisdiction pack: no owner, firm or workspace), or null. */
    fun everyone(resource: Resource): Candidate? {
        val unowned = resource.owner == null && resource.firm == null && resource.workspace == null
        val platform = unowned && resource.type in EVERYONE_TYPES
        return if (platform) candidate(RelationshipKind.EVERYONE, Relationships.EVERYONE) else null
    }

    /** A personal account asking for a workspace permission needs the accountant tier first. */
    fun tierRequired(
        subject: Subject,
        permission: Permission,
    ): Boolean = subject is Subject.Person && permission.audience == Audience.WORKSPACE && !subject.isAccountantTier

    /** A custodian token naming another workspace than the one in custody of the taxpayer. */
    fun mismatchReason(
        subject: Subject.Person,
        resource: Resource,
        match: Candidate,
    ): DenyReason? =
        if (match.kind == RelationshipKind.CUSTODIAN && subject.ws != resource.workspace) {
            DenyReason.WORKSPACE_MISMATCH
        } else {
            null
        }

    /** `case.create` and pack reads need an open jurisdiction, except for staff. */
    fun jurisdictionReason(
        permission: Permission,
        resource: Resource,
        match: Candidate,
    ): DenyReason? {
        val checked = permission in JURISDICTION_PERMISSIONS && match.kind != RelationshipKind.STAFF
        return if (checked && !resource.jurisdictionOpen) DenyReason.JURISDICTION_NOT_OPEN else null
    }

    /** The reason of the conditions `tierAccountant` and `slotAvailable`, or null when they hold. */
    fun conditionReason(
        condition: Condition,
        subject: Subject.Person,
        context: DecisionContext,
    ): DenyReason? =
        when (condition) {
            Condition.TIER_ACCOUNTANT -> if (subject.isAccountantTier) null else DenyReason.TIER_REQUIRED
            Condition.SLOT_AVAILABLE -> if (context.slots?.available == true) null else DenyReason.SLOT_LIMIT_REACHED
            else -> null
        }

    private fun candidate(
        kind: RelationshipKind,
        bundle: Bundle,
    ): Candidate = Candidate(kind, bundle.name, bundle.permissions, bundle.conditional)
}
