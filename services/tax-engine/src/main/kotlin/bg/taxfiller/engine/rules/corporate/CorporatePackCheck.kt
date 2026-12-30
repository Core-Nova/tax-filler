package bg.taxfiller.engine.rules.corporate

import bg.taxfiller.engine.model.CorporateInstalments
import bg.taxfiller.engine.rules.RuleBook.Companion.repeated
import java.math.BigDecimal

/** Checks the company tax files against each other when the service starts, so a mistake in a pack is found before a return. */
object CorporatePackCheck {
    fun require(
        pack: CorporatePack,
        taxYear: Int,
    ) {
        val problems = problems(pack, taxYear)
        require(problems.isEmpty()) { "corporate pack: ${problems.joinToString("; ")}" }
    }

    /** What is wrong with [pack]; empty when nothing is. */
    fun problems(
        pack: CorporatePack,
        taxYear: Int,
    ): List<String> =
        listOfNotNull("the files are for ${pack.main.taxYear}, the pack for $taxYear".takeIf { pack.main.taxYear != taxYear }) +
            pack.book.problems(CorporateRules.ALL) + unique(pack) + needed(pack) + percents(pack) + assets(pack) + advances(pack) +
            sizes(pack) + topics(pack)

    private fun unique(pack: CorporatePack): List<String> {
        val parts = pack.parts
        return repeated("entity kind", pack.main.entityKinds.map { it.kind }) +
            repeated("line", pack.main.lines.map { it.key }) +
            repeated("adjustment", parts.adjustments.adjustments.map { it.code }) +
            repeated("asset category", parts.assets.categories.map { it.category }) +
            repeated(
                "donation",
                pack.main.donations.kinds
                    .map { it.kind },
            ) +
            repeated("social expense", parts.expenseTax.socialKinds.map { it.kind }) +
            repeated("use", parts.expenseTax.useKinds.map { it.kind }) +
            repeated("payment", parts.withholding.payments.map { it.kind }) +
            repeated("size", parts.sizes.sizes.map { it.category })
    }

    private fun needed(pack: CorporatePack): List<String> {
        val codes =
            pack.parts.adjustments.adjustments
                .map { it.code }
                .toSet()
        return (
            CorporateLines.ALL -
                pack.main.lines
                    .map { it.key }
                    .toSet()
        ).map { "no text for line $it" } +
            (CorporateComputedAdjustments.ALL - codes).map { "adjustment $it is missing" } +
            pack.parts.expenseTax.useKinds
                .filter { it.flatPercent == null && !it.units }
                .map { "use ${it.kind} needs a flat share or units" } +
            pack.main.entityKinds
                .filter { it.deadlines.isEmpty() }
                .map { "entity kind ${it.kind} has no deadline" }
    }

    private fun percents(pack: CorporatePack): List<String> {
        val parts = pack.parts
        val named =
            pack.main.entityKinds.map { it.kind to it.taxPercent } +
                pack.main.donations.kinds
                    .mapNotNull { d -> d.capPercent?.let { d.kind to it } } +
                parts.expenseTax.useKinds.mapNotNull { u -> u.flatPercent?.let { u.kind to it } } +
                parts.withholding.payments.map { it.kind to it.percent } +
                parts.assets.categories.mapNotNull { c -> c.percent?.let { c.category to it } } +
                parts.assets.categories
                    .flatMap { it.options }
                    .map { it.option to it.percent } +
                listOf("losses" to pack.main.losses.thisYear.capPercent, "losses left" to pack.main.losses.left.capPercent) +
                listOf(parts.expenseTax.representative, parts.expenseTax.social, parts.expenseTax.personalUse).map {
                    "expense tax" to
                        it.percent
                }
        return named.filter { it.second !in PERCENTS }.map { "${it.first} has a wrong percentage" }
    }

    private fun assets(pack: CorporatePack): List<String> =
        pack.parts.assets.categories.filter { (it.percent == null) == (it.minYears == null) }.map {
            "asset category ${it.category} needs either a percentage or years"
        } +
            pack.parts.assets.categories.flatMap { c ->
                c.options.filter { it.percent <= (c.percent ?: BigDecimal.ZERO) }.map { "option ${it.option} is not above its category" }
            }

    private fun advances(pack: CorporatePack): List<String> {
        val defs = pack.parts.advances.instalments
        val limits = defs.map { it.netSalesAbove }
        return CorporateInstalments.entries
            .filter { kind ->
                defs.count { it.kind == kind } != 1
            }.map { "instalments $it are not there once" } +
            listOfNotNull(
                "the limits of the instalments do not rise".takeIf { limits != limits.sorted() },
                "the first instalment limit is not 0".takeIf { limits.firstOrNull()?.signum() != 0 },
            ) +
            defs
                .filter {
                    it.kind != CorporateInstalments.NONE && (it.parts < 1 || it.deadlines.isEmpty() || it.underForecast == null)
                }.map {
                    "instalments ${it.kind} are not complete"
                }
    }

    private fun sizes(pack: CorporatePack): List<String> {
        val sizes = pack.parts.sizes
        val limited = sizes.sizes.mapNotNull { it.limits }
        return listOfNotNull(
            "only the last size has no limits".takeIf {
                sizes.sizes.dropLast(1).any { it.limits == null } ||
                    sizes.sizes.last().limits != null
            },
            "the limits of the sizes do not rise".takeIf { limited.map { it.assets } != limited.map { it.assets }.sorted() },
            "the audit test names an unknown size".takeIf { sizes.sizes.none { it.category == sizes.audit.category } },
            "the simplified statements name an unknown entity kind".takeIf { pack.entity(sizes.simplified.entityKind) == null },
            "the audit test names an unknown entity kind".takeIf { pack.entity(sizes.audit.publicBenefitKind) == null },
        )
    }

    /** A note with an unknown topic would never be shown. */
    private fun topics(pack: CorporatePack): List<String> {
        val known = CorporateTopics.ALL + pack.main.entityKinds.map { it.kind }
        return (pack.main.verify + pack.main.notChecked)
            .filter {
                it.topic != null && it.topic !in known
            }.map { "note ${it.key} has unknown topic ${it.topic}" }
    }

    private val PERCENTS = BigDecimal.ZERO..BigDecimal(100)
}
