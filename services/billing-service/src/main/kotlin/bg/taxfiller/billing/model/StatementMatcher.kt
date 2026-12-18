package bg.taxfiller.billing.model

/**
 * Proposes which open invoice a credit line of the firm's own bank statement pays (AF41c). Pure: the lines, the
 * invoices and the names come in, proposals go out. A line matches an invoice only when both hold:
 * - the amount equals what is still open on the invoice, in the same currency (decimal comparison, no conversion);
 * - evidence in the line's reference or counterparty name: the invoice's number (a run of digits equal to it, or equal
 *   once leading zeros are dropped with at least [MIN_SIGNIFICANT_DIGITS] digits left), else a name of its client group
 *   or entity (whole words, case and punctuation ignored, at least [MIN_NAME_LENGTH] characters).
 * A number match wins over a name match. Two or more invoices with the same evidence are ambiguous: the proposal lists
 * them and none is picked. Debit lines, zero lines and lines without evidence give no proposal.
 */
object StatementMatcher {
    const val MIN_SIGNIFICANT_DIGITS = 3
    const val MIN_NAME_LENGTH = 3

    /** At most this many candidates are kept for one ambiguous line. */
    const val MAX_CANDIDATES = 20

    private val DIGITS = Regex("\\d+")

    /** The proposals for [lines]; [namesOf] gives the names an invoice's client group and entity go by. */
    fun propose(
        lines: List<StatementLine>,
        invoices: List<PayableInvoice>,
        namesOf: (PayableInvoice) -> List<String>,
    ): List<MatchProposal> = lines.mapNotNull { proposal(it, sameAmount(it, invoices), namesOf) }

    /** The invoices whose open amount and currency equal some credit line's: only their names are worth reading. */
    fun amountCandidates(
        lines: List<StatementLine>,
        invoices: List<PayableInvoice>,
    ): List<PayableInvoice> = lines.flatMap { sameAmount(it, invoices) }.distinctBy { it.id }

    /** Whether [number] is written in [text] as a run of digits. */
    fun numberIn(
        number: String,
        text: String,
    ): Boolean {
        val significant = number.trimStart('0')
        return DIGITS.findAll(text).any { run ->
            run.value == number || (run.value.trimStart('0') == significant && significant.length >= MIN_SIGNIFICANT_DIGITS)
        }
    }

    /** Whether [name] appears in [text] as whole words, case and punctuation ignored. */
    fun nameIn(
        name: String,
        text: String,
    ): Boolean {
        val wanted = words(name)
        if (wanted.joinToString(" ").length < MIN_NAME_LENGTH) return false
        val have = words(text)
        if (wanted.size > have.size) return false
        return (0..have.size - wanted.size).any { start -> have.subList(start, start + wanted.size) == wanted }
    }

    private fun proposal(
        line: StatementLine,
        pool: List<PayableInvoice>,
        namesOf: (PayableInvoice) -> List<String>,
    ): MatchProposal? {
        if (pool.isEmpty()) return null
        val text = listOfNotNull(line.reference, line.counterpartyName).joinToString(" ")
        if (text.isBlank()) return null
        val byNumber = pool.filter { numberIn(it.number, text) }
        if (byNumber.isNotEmpty()) return MatchProposal(line, StatementMatching.BY_NUMBER, byNumber.take(MAX_CANDIDATES))
        val byName = pool.filter { invoice -> namesOf(invoice).any { nameIn(it, text) } }
        if (byName.isNotEmpty()) return MatchProposal(line, StatementMatching.BY_CLIENT_NAME, byName.take(MAX_CANDIDATES))
        return null
    }

    private fun sameAmount(
        line: StatementLine,
        invoices: List<PayableInvoice>,
    ): List<PayableInvoice> {
        if (line.amount.signum() <= 0) return emptyList()
        return invoices.filter { it.currency == line.currency && it.open.compareTo(line.amount) == 0 }
    }

    private fun words(text: String): List<String> =
        text
            .lowercase()
            .map { if (it.isLetterOrDigit()) it else ' ' }
            .joinToString("")
            .split(' ')
            .filter { it.isNotEmpty() }
}
