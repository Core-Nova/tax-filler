package bg.taxfiller.accounting.service.payroll

import bg.taxfiller.accounting.model.payroll.AccountChange
import bg.taxfiller.accounting.model.payroll.AccountSum
import bg.taxfiller.accounting.model.payroll.ComputedDeclarations
import bg.taxfiller.accounting.model.payroll.Declaration1
import bg.taxfiller.accounting.model.payroll.DeclarationEntry
import bg.taxfiller.accounting.model.payroll.DeclarationsRequest
import bg.taxfiller.accounting.model.payroll.FiledResult
import bg.taxfiller.accounting.model.payroll.PayrollEngine
import bg.taxfiller.accounting.model.payroll.RunCorrection
import java.math.BigDecimal

/**
 * What must follow a month that was filed and then changed (payroll-and-insurance skill, 4.6): for each declaration 1 that
 * differs one that corrects it (`К`, every field again), for each that should not have been sent one that deletes it
 * (`З`), and new ones; the ones that did not change are not sent again. Whether a correction may still be filed without
 * permission, and the declaration 6 for the difference, a person decides.
 */
class RunCorrections(
    private val engine: PayrollEngine,
) {
    fun of(
        filed: FiledResult,
        now: DeclarationsRequest,
        built: ComputedDeclarations,
    ): RunCorrection {
        val before = filed.result
        val old = before.declarations.declaration1.associateBy { it.ref }
        val new = built.declaration1.associateBy { it.ref }
        val oldEntries = before.entries.associateBy { it.ref }
        val written = now.entries.mapNotNull { entry -> written(entry, new[entry.ref], oldEntries[entry.ref], old[entry.ref]) }
        val kept =
            now.entries
                .filter { it.ref in new && same(it, oldEntries[it.ref]) }
                .map { it.ref }
                .toSet()
        val deleted = before.entries.filter { it.ref in old && it.ref !in kept }.map { deletion(it, old.getValue(it.ref)) }
        val entries = deleted + written
        val answer = if (entries.isEmpty()) null else engine.declarations(now.copy(entries = entries, activeContracts = null))
        return RunCorrection(
            ofRevision = filed.revision,
            declaration1 = answer?.declaration1.orEmpty(),
            accounts = accounts(before.declarations.accounts, built.accounts),
            // only what is said of a row: the sums of this call are over the corrected rows, not over the month
            findings = answer?.findings.orEmpty().filter { it.ref != null } - built.findings.toSet(),
            verify = answer?.verify.orEmpty() - built.verify.toSet(),
        )
    }

    /** The declaration to send for [entry], or null when it is as it was filed, or none is due. */
    private fun written(
        entry: DeclarationEntry,
        row: Declaration1?,
        oldEntry: DeclarationEntry?,
        oldRow: Declaration1?,
    ): DeclarationEntry? =
        when {
            row == null -> null
            oldRow == null || !same(entry, oldEntry) -> entry
            row.fields == oldRow.fields -> null
            else -> entry.copy(correction = CHANGE, accepted = oldRow.fields)
        }

    /** A correction may change neither the person nor the kind of insured: then the old one is deleted and a new one sent. */
    private fun same(
        entry: DeclarationEntry,
        old: DeclarationEntry?,
    ): Boolean = old != null && identityOf(entry) == identityOf(old)

    private fun identityOf(entry: DeclarationEntry) =
        listOf(entry.person.identifier, entry.person.identifierKind, entry.pay?.terms?.insuredKind, entry.civil?.kind)

    private fun deletion(
        entry: DeclarationEntry,
        row: Declaration1,
    ) = entry.copy(ref = "${entry.ref}$DELETED", correction = DELETION, accepted = row.fields)

    private fun accounts(
        filed: List<AccountSum>,
        now: List<AccountSum>,
    ): List<AccountChange> {
        val before = filed.associate { it.account to it.amount }
        val after = now.associate { it.account to it.amount }
        return (after.keys + before.keys).map { account ->
            val old = before[account] ?: BigDecimal.ZERO
            val new = after[account] ?: BigDecimal.ZERO
            AccountChange(account, old, new, new - old)
        }
    }

    companion object {
        /** Field 1 of declaration 1. */
        const val CHANGE = "К"
        const val DELETION = "З"

        /** What the reference of a deleted declaration ends with: the same contract may also have a new one. */
        const val DELETED = ":deleted"
    }
}
