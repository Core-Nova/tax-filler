package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.JurisdictionKey
import org.springframework.core.io.support.PathMatchingResourcePatternResolver

/**
 * Several pack versions of one tax year (QX04). A case keeps working against the LATEST version;
 * older ones are kept only so the rules below can be checked and a past version can be audited.
 *
 * The rule that makes this safe: a question key keeps its meaning and its answer type. Rewording
 * (text, help, options' labels) keeps the key. A new question gets a new key. A change of type
 * means a new key, because stored answers under the old key would no longer validate. One widening
 * is allowed: SINGLE to MULTI with the same option values, because the interview reads a stored
 * single option as the list of that option ([Interview], F1 in 2026.0.10).
 */
object PackVersions {
    /** Orders version ids such as 2026.0.4 and 2026.0.10 by their numeric parts, not as text. */
    val byVersion: Comparator<RulePack> =
        Comparator { a, b -> compareVersions(a.version, b.version) }

    fun compareVersions(
        a: String,
        b: String,
    ): Int {
        val x = a.split('.').map { it.toIntOrNull() ?: 0 }
        val y = b.split('.').map { it.toIntOrNull() ?: 0 }
        val diff = x.zip(y).map { (i, j) -> i.compareTo(j) }.firstOrNull { it != 0 }
        return diff ?: x.size.compareTo(y.size)
    }

    /** Older versions of a pack live in the folder `rulepacks/<country>/<year>/history`; the current one stays in `questions.yaml`. */
    fun loadHistory(key: JurisdictionKey): List<RulePack> {
        val files =
            try {
                PathMatchingResourcePatternResolver().getResources("classpath:${key.dir}/history/*.yaml").toList()
            } catch (_: java.io.FileNotFoundException) {
                // no folder means no older versions yet
                emptyList()
            }
        return files.map { res -> res.inputStream.use { RulePack.parse(it) } }.sortedWith(byVersion)
    }

    /** The version ids of a pack, oldest first, ending with [latest]. */
    fun versions(
        key: JurisdictionKey,
        latest: RulePack,
    ): List<String> = (loadHistory(key) + latest).map { it.version }

    /**
     * Fails when [packs] (any order) do not form a valid history of one tax year: same year and
     * currency, distinct version ids, and no key declared with different `type` in two versions.
     */
    fun validate(packs: List<RulePack>) {
        if (packs.isEmpty()) return
        require(packs.map { it.taxYear }.toSet().size == 1) { "pack versions of different tax years" }
        require(packs.map { it.currency }.toSet().size == 1) { "pack versions of one tax year differ in currency" }
        require(packs.map { it.version }.toSet().size == packs.size) { "duplicate pack version ids" }
        val typeByKey = HashMap<String, Pair<QuestionType, String>>()
        packs.sortedWith(byVersion).forEach { pack ->
            pack.questions.forEach { q ->
                val before = typeByKey[q.key]
                require(before == null || before.first == q.type || widens(before.first, q.type)) {
                    "question ${q.key} has type ${before!!.first} in ${before.second} but ${q.type} in ${pack.version}: " +
                        "a change of type needs a new key"
                }
                typeByKey[q.key] = q.type to pack.version
            }
        }
    }

    /** SINGLE to MULTI keeps every stored answer readable (one option becomes a list of one). */
    private fun widens(
        from: QuestionType,
        to: QuestionType,
    ): Boolean = from == QuestionType.SINGLE && to == QuestionType.MULTI
}
