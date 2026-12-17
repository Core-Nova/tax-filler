package bg.taxfiller.jurisdictions.bg.print

/**
 * Reads the personal details filing-service answered at print time (JSON objects as maps, see libs/jurisdiction's
 * `DetailSources`) into the models of the sheets. An answer without the fields every answer has (the case version, the
 * declarant, the stored details) counts as not available: the sheets then print blank lines, as when filing did not
 * answer. Personal data: never stored, never logged.
 */
internal object DetailsReader {
    /** `GET /v1/cases/{id}/details/children`: what forms 2005 and 2006 need. */
    fun children(body: Map<String, Any?>?): ChildrenDeclaration? {
        if (body == null) return null
        val version = (body["caseVersion"] as? Number)?.toInt() ?: return null
        val declarant = body["declarant"] as? Map<*, *> ?: return null
        val children = body["children"] as? List<*> ?: return null
        return ChildrenDeclaration(
            caseVersion = version,
            whole = body["whole"] as? Boolean ?: false,
            declarant = person(declarant),
            taxResidence = text(body, "taxResidence"),
            children = children.filterIsInstance<Map<*, *>>().map(::child),
        )
    }

    /** `GET /v1/cases/{id}/details`: the spouse (Appendix 10 Part V) and the repaired home's address (Part VIII). */
    fun parties(body: Map<String, Any?>?): ReliefParties? {
        if (body == null) return null
        val version = ((body["case"] as? Map<*, *>)?.get("version") as? Number)?.toInt() ?: return null
        val stored = body["stored"] as? Map<*, *> ?: return null
        return ReliefParties(
            caseVersion = version,
            spouse = (stored["spouse"] as? Map<*, *>)?.let(::spouse),
            home = (stored["repairedHome"] as? Map<*, *>)?.let(::home),
        )
    }

    private fun spouse(node: Map<*, *>): DeclaredSpouse =
        DeclaredSpouse(
            firstName = text(node, "firstName"),
            middleName = text(node, "middleName"),
            lastName = text(node, "lastName"),
            personalId = text(node, "personalId"),
            loanSignedBy = text(node, "loanSignedBy"),
        )

    private fun home(node: Map<*, *>): DeclaredHome =
        DeclaredHome(
            region = text(node, "region"),
            municipality = text(node, "municipality"),
            settlement = text(node, "settlement"),
            postcode = text(node, "postcode"),
            street = text(node, "street"),
        )

    private fun child(node: Map<*, *>): DeclaredChild =
        DeclaredChild(
            person = person(node["person"] as? Map<*, *> ?: emptyMap<String, Any?>()),
            birthDate = text(node, "birthDate"),
            residence = text(node, "residence"),
            role = text(node, "role"),
            notInStateCare = node["notInStateCare"] as? Boolean,
            disabled = node["disabled"] as? Boolean ?: false,
            decision =
                (node["disabilityDecision"] as? Map<*, *>)?.let {
                    DeclaredDecision(text(it, "number"), text(it, "date"), text(it, "validUntil"))
                },
            otherParent = (node["otherParent"] as? Map<*, *>)?.let(::person),
        )

    private fun person(node: Map<*, *>): DeclaredPerson =
        DeclaredPerson(
            firstName = text(node, "firstName"),
            middleName = text(node, "middleName"),
            lastName = text(node, "lastName"),
            personalId = text(node, "personalId"),
            personalIdKind = text(node, "personalIdKind"),
        )

    private fun text(
        node: Map<*, *>,
        name: String,
    ): String? = node[name] as? String
}
