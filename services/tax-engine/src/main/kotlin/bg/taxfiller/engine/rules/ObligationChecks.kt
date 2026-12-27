package bg.taxfiller.engine.rules

/**
 * The load-time checks of an [ObligationPack] against the same pack's [deadlines] and the document types of its
 * `documents.yaml` ([docTypes]; null for a pack without one, TX26: then they are not checked): every name leads
 * somewhere, every question is used, texts are plain.
 */
internal class ObligationChecks(
    private val pack: ObligationPack,
    private val deadlines: DeadlinePack,
    private val docTypes: Set<String>?,
) {
    private val amountKeys = pack.amounts.map { it.key }.toSet()
    private val groupKeys = pack.groups.map { it.key }.toSet()

    fun run() {
        listOf(
            "question" to pack.questions.map { it.key },
            "group" to pack.groups.map { it.key },
            "obligation" to pack.obligations.map { it.key },
            "hint" to pack.hints.map { it.key },
        ).forEach { (what, keys) ->
            require(
                keys.toSet().size == keys.size,
            ) { "two ${what}s with one key: ${keys.groupBy { it }.filter { it.value.size > 1 }.keys}" }
            keys.forEach { require(DeadlineChecks.KEY.matches(it)) { "$what key '$it' is not snake_case" } }
        }
        pack.questions.forEachIndexed(::checkQuestion)
        pack.groups.forEach { g -> g.any.forEach { all -> all.forEach { checkCondition("group ${g.key}", it, groups = false) } } }
        pack.obligations.forEachIndexed(::checkObligation)
        pack.hints.forEach { h -> h.`when`.forEach { checkCondition("hint ${h.key}", it) } }
        pack.kinds.forEach { k ->
            require(k.kind in DeadlinePack.ENTITY_KINDS) { "kinds: unknown entity kind '${k.kind}'" }
            k.`when`.forEach { checkCondition("kind ${k.kind}", it) }
        }
        pack.amounts.forEach(::checkAmount)
        pack.annualReturn.obligations.forEach { key ->
            require(pack.obligations.any { it.key == key }) { "annualReturn: unknown obligation '$key'" }
        }
        checkEveryQuestionUsed()
        val problems = pack.texts().flatMap { (path, text) -> PlainText.problems(path, text) }
        require(problems.isEmpty()) { "${ObligationPack.FILE}: ${problems.joinToString("; ")}" }
    }

    private fun checkQuestion(
        index: Int,
        q: ProfileQuestion,
    ) {
        val what = "question ${q.key}"
        require(q.type in TYPES) { "$what: unknown type '${q.type}'" }
        val chooses = q.type == ObligationPack.CHOICE || q.type == ObligationPack.MULTI_CHOICE
        require(chooses == q.options.isNotEmpty()) { "$what: options are for choice and multi_choice, which need them" }
        require(q.values().toSet().size == q.values().size) { "$what: two options with one value" }
        q.amounts.forEach { require(it in amountKeys) { "$what: unknown amount '$it'" } }
        val earlier = pack.questions.take(index).map { it.key }
        q.askWhen.forEach {
            checkCondition("$what askWhen", it, groups = false)
            require(it.any != null && it.question in earlier) { "$what: askWhen needs { question, any } of an earlier question" }
        }
    }

    private fun checkCondition(
        what: String,
        c: AnswerCondition,
        groups: Boolean = true,
    ) {
        val group = c.group ?: c.notGroup
        val forms = listOf(c.any != null, c.none != null, c.inYear, c.group != null, c.notGroup != null).count { it }
        require(forms == 1 && (group == null) == (c.question != null)) { "$what: a condition has exactly one form" }
        if (group != null) {
            require(groups && group in groupKeys) { "$what: unknown group '$group'" }
            return
        }
        val question = pack.question(c.question!!) ?: throw IllegalArgumentException("$what: unknown question '${c.question}'")
        require(c.inYear == (question.type == ObligationPack.DATE)) { "$what: inYear is for a date question, any and none for the others" }
        val values = c.any ?: c.none
        require(values == null || (values.isNotEmpty() && values.all { it in question.values() })) {
            "$what: ${question.key} has no answer ${values?.filterNot { it in question.values() }}"
        }
    }

    private fun checkObligation(
        index: Int,
        o: PersonObligation,
    ) {
        val what = "obligation ${o.key}"
        require(o.actions.isNotEmpty() && o.actions.all { it in ACTIONS }) { "$what: actions are some of $ACTIONS" }
        require(o.authority in AUTHORITIES) { "$what: unknown authority '${o.authority}'" }
        require(o.recurrence in RECURRENCES) { "$what: unknown recurrence '${o.recurrence}'" }
        require(o.support == null || o.support.level in SUPPORT) { "$what: support is one of $SUPPORT" }
        require(o.legalRef.isNotBlank() && o.because.isNotEmpty()) { "$what needs a legalRef and a reason" }
        (o.because.flatMap { it.`when` } + o.unless + o.optionalWhen).forEach { checkCondition(what, it) }
        require(o.alongside == null || pack.obligations.take(index).any { it.key == o.alongside }) {
            "$what: alongside names an earlier obligation, not '${o.alongside}'"
        }
        o.amounts.forEach { require(it in amountKeys) { "$what: unknown amount '$it'" } }
        checkDocuments(what, o.documents)
        require(o.penalty == null || deadlines.penalty(o.penalty) != null) { "$what: unknown penalty '${o.penalty}'" }
        checkDates(what, o)
    }

    private fun checkDocuments(
        what: String,
        documents: List<ObligationDocument>,
    ) {
        require(documents.distinctBy { it.type }.size == documents.size) { "$what: a document is there twice" }
        documents.forEach { d ->
            require(docTypes == null || d.type in docTypes || d.type in pack.documents) { "$what: unknown document '${d.type}'" }
            d.`when`.forEach { checkCondition("$what document ${d.type}", it) }
        }
    }

    private fun checkDates(
        what: String,
        o: PersonObligation,
    ) {
        val sources = listOf(o.deadlines.isNotEmpty(), o.event != null, o.correctionOf != null).count { it }
        require(sources <= 1) { "$what: dates come from deadlines, an event or a correction window, not two of them" }
        require(sources == 1 || o.note != null) { "$what has no date, so its note must say what is known" }
        require(o.deadlines.isNotEmpty() || (o.from == null && o.until == null)) { "$what: from and until cut deadlines" }
        o.deadlines.forEach { require(deadlines.deadline(it) != null) { "$what: unknown deadline '$it'" } }
        o.event?.let { require(deadlines.event(it.rule) != null) { "$what: unknown event '${it.rule}'" } }
        o.correctionOf?.let { c ->
            require(deadlines.corrections.any { it.returnRule == c }) { "$what: '$c' has no correction window" }
        }
        listOfNotNull(o.from, o.until, o.event?.date).forEach {
            require(pack.question(it)?.type == ObligationPack.DATE) { "$what: '$it' is not a date question" }
        }
    }

    private fun checkAmount(a: ObligationAmount) {
        require((a.value == null) != (a.parameter == null)) { "amount ${a.key}: either a value or a parameter" }
        require(a.parameter != null || !a.legalRef.isNullOrBlank()) { "amount ${a.key} needs a legalRef" }
        require(a.value == null || (a.value.signum() >= 0 && a.value.scale() <= 2)) { "amount ${a.key}: non-negative, at most 2 decimals" }
    }

    /** A question nothing depends on would be asked for no reason. */
    private fun checkEveryQuestionUsed() {
        val conditions =
            pack.questions.flatMap { it.askWhen } + pack.groups.flatMap { it.any.flatten() } + pack.hints.flatMap { it.`when` } +
                pack.obligations.flatMap { o ->
                    o.because.flatMap { it.`when` } + o.unless + o.optionalWhen +
                        o.documents.flatMap { it.`when` }
                }
        val dates = pack.obligations.flatMap { listOfNotNull(it.from, it.until, it.event?.date) }
        val used = conditions.mapNotNull { it.question }.toSet() + dates
        pack.questions.forEach { require(it.key in used) { "question ${it.key} decides nothing" } }
    }

    private companion object {
        val TYPES = setOf(ObligationPack.YES_NO, ObligationPack.CHOICE, ObligationPack.MULTI_CHOICE, ObligationPack.DATE)
        val ACTIONS = listOf("file", "pay", "register")
        val AUTHORITIES = setOf("nra", "bnb", "nsi", "municipality", "registry_agency", "farm_register", "employer")
        val RECURRENCES = setOf("once", "month", "quarter", "year")
        val SUPPORT = listOf("yes", "partly", "no")
    }
}
