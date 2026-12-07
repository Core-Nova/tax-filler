package bg.taxfiller.security.authz

/** One relationship the subject has to the resource, with what its bundle holds. */
internal data class Candidate(
    val kind: RelationshipKind,
    val bundle: String,
    val permissions: Set<Permission>,
    val conditional: Map<Permission, Condition>,
) {
    fun covers(permission: Permission): Boolean = permission in permissions || permission in conditional
}
