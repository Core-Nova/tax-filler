package bg.taxfiller.security.authz

/** Decides whether [Subject] may use a [Permission] on a [Resource]; one place for the platform's access rules. */
fun interface PolicyDecider {
    fun decide(
        subject: Subject,
        permission: Permission,
        resource: Resource,
        context: DecisionContext,
    ): Decision
}
