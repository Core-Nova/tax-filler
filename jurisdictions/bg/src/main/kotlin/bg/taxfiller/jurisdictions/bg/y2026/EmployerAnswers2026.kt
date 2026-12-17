package bg.taxfiller.jurisdictions.bg.y2026

/**
 * The employment answers E4 (one of the employers was the main employer on 31 December) and E5 (an employer applied
 * reliefs during the year) against the documents: the certificate (or NRA row) is the source, the answers only catch a
 * box or relief row that was not typed. E4 decides nothing on its own: the main-employer box on each certificate does.
 */
object EmployerAnswers2026 {
    fun check(
        run: Run2026,
        items: List<ItemFields>,
    ) {
        if (items.isEmpty()) return
        val marked = items.filter { EmploymentCertificates2026.isMainEmployer(it) }
        when {
            run.eq("E4", "yes") && marked.isEmpty() -> run.warning("main_employer_not_marked", "answer:E4")
            run.eq("E4", "no") && marked.isNotEmpty() ->
                run.warning("main_employer_answer_conflict", *(listOf("answer:E4") + marked.map { it.ref }).toTypedArray())
            else -> Unit
        }
        val withReliefs =
            items.any { f -> EmploymentCertificates2026.RELIEF_FIELDS.any { (field, _) -> (f.amount(field)?.signum() ?: 0) > 0 } }
        if (run.eq("E5", "yes") && !withReliefs) run.warning("employer_reliefs_missing", "answer:E5")
    }
}
