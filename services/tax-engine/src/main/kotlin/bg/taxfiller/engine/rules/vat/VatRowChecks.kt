package bg.taxfiller.engine.rules.vat

import bg.taxfiller.engine.model.VatFinding
import bg.taxfiller.engine.model.VatLedgerName

/** What the tax authority refuses in one row (приложение № 12): types, codes, columns, signs and sums. */
internal class VatRowStructureCheck : VatRowCheck() {
    override fun check(at: VatRowPlace): List<VatFinding> = codes(at) + amounts(at) + partner(at) + callOff(at)

    private fun codes(at: VatRowPlace): List<VatFinding> {
        val type = at.type
        val kindCode = at.row.operationKind?.takeIf { it.isNotBlank() }
        val kind = kindCode?.let(at.pack::operationKind)
        val badKind =
            kindCode != null &&
                (
                    kind == null ||
                        at.ledger !in kind.ledgers ||
                        at.month.after(kind.until) ||
                        kind.callOff != (type?.role == VatDocumentRole.CALL_OFF)
                )
        return listOfNotNull(
            at.finding(VatRules.ROW_TYPE_LEDGER, type == null || at.ledger !in type.ledgers || at.month.after(type.until), TYPE),
            at.finding(VatRules.ROW_OPERATION_KIND, badKind, KIND),
            at.finding(VatRules.ROW_CASH_SCHEME, cashOutsideScheme(at), TYPE),
        )
    }

    private fun cashOutsideScheme(at: VatRowPlace): Boolean =
        at.ledger == VatLedgerName.SALES && at.type?.role == VatDocumentRole.CASH && !at.month.registrant.cashAccounting

    private fun amounts(at: VatRowPlace): List<VatFinding> {
        val unknown =
            at.row.amounts.keys
                .filterNot { it in at.def.amountColumns }
        val signs =
            at.row.amounts.values
                .map { it.signum() }
                .filter { it != 0 }
                .distinct()
        val sums =
            at.def.totals
                .filterKeys { at.type?.freeTotal != true }
                .filter { (total, parts) -> at.row.amount(total).compareTo(parts.map(at.row::amount).total()) != 0 }
        val parts =
            if (at.type?.freeTotal == true) {
                at.def.totals.values
                    .flatten() +
                    at.def.totals.keys
                        .drop(1)
            } else {
                emptyList()
            }
        return listOfNotNull(at.finding(VatRules.ROW_SAME_SIGN, signs.size > 1)) +
            unknown.mapNotNull { at.finding(VatRules.ROW_AMOUNT_COLUMN, true, it) } +
            sums.keys.mapNotNull { at.finding(VatRules.ROW_SALES_SUMS, true, it) } +
            parts.filterNot { at.row.amount(it).isZero() }.mapNotNull { at.finding(VatRules.ROW_SALES_SUMS, true, it) }
    }

    private fun partner(at: VatRowPlace): List<VatFinding> =
        listOfNotNull(
            at.finding(VatRules.ROW_NAME_WITH_ID, !at.row.partnerId.isNullOrBlank() && at.row.partnerName.isNullOrBlank(), PARTNER_NAME),
        )

    /** Types 04 and 05 fill columns 1, 3 to 8, 8а and 9. */
    private fun callOff(at: VatRowPlace): List<VatFinding> {
        if (at.type?.role != VatDocumentRole.CALL_OFF) return emptyList()
        val row = at.row
        val kind = row.operationKind?.let(at.pack::operationKind)
        val numberOnly = kind?.noSubjectText == true && !VAT_NUMBER.matches(row.subject.orEmpty().trim())
        val empty =
            mapOf(
                PARTNER_ID to row.partnerId.isNullOrBlank(),
                PARTNER_NAME to row.partnerName.isNullOrBlank(),
                SUBJECT to (row.subject.isNullOrBlank() || numberOnly),
                KIND to (kind == null || !kind.callOff),
                FIRST_AMOUNT to (FIRST_AMOUNT !in row.amounts),
            )
        return empty.mapNotNull { (column, missing) -> at.finding(VatRules.ROW_CALL_OFF, missing, column) }
    }

    /** Printed columns that are the same in both ledgers. */
    companion object {
        const val SERIAL = "1"
        const val BRANCH = "2"
        const val TYPE = "3"
        const val NUMBER = "4"
        const val DATE = "5"
        const val PARTNER_ID = "6"
        const val PARTNER_NAME = "7"
        const val SUBJECT = "8"
        const val KIND = "8а"
        const val FIRST_AMOUNT = "9"
        private val VAT_NUMBER = Regex("^[A-Z]{2}[A-Z0-9+*]{2,13}$")
    }
}

/** What a person should look at in one row: the tax against its base, the partner's number, the dates and the credit. */
internal class VatRowWarningCheck(
    private val identifiers: HomeIdentifierCheck,
) : VatRowCheck() {
    override fun check(at: VatRowPlace): List<VatFinding> =
        rates(at) + listOfNotNull(sign(at), counterparty(at)) + credit(at) + registration(at) + branch(at)

    private fun rates(at: VatRowPlace): List<VatFinding> {
        if (at.type?.freeTotal == true) return emptyList()
        val t = at.pack.main.tolerance
        val tolerance = if (at.type?.role == VatDocumentRole.SUMMARY) t.summary else t.document
        return at.def.rateChecks.filterNot { at.row.operationKind?.trim() in it.exceptKinds }.mapNotNull { check ->
            val base = check.bases.map(at.row::amount).total()
            val bounds = listOf(check.from, check.to).map { base.multiply(it).movePointLeft(2) }
            val tax = at.row.amount(check.tax)
            val outside = tax < bounds.min() - tolerance || tax > bounds.max() + tolerance
            at.finding(VatRules.ROW_VAT_RATE, outside, check.tax)
        }
    }

    private fun sign(at: VatRowPlace): VatFinding? = at.finding(VatRules.ROW_CREDIT_NOTE_SIGN, at.type?.sign != null && at.cancels())

    private fun counterparty(at: VatRowPlace): VatFinding? {
        val id =
            at.row.partnerId
                ?.filterNot(Char::isWhitespace)
                .orEmpty()
        if (id.isEmpty() || id == at.pack.main.partnerIds.anonymous) return null
        return at.finding(VatRules.ROW_COUNTERPARTY_ID, !validPartner(at.pack, id), VatRowStructureCheck.PARTNER_ID)
    }

    private fun validPartner(
        pack: VatPack,
        id: String,
    ): Boolean {
        val ids = pack.main.partnerIds
        if (id.startsWith(ids.homePrefix)) return ids.homePattern.matches(id) && identifiers.isValid(id.removePrefix(ids.homePrefix))
        if (id.first().isLetter()) return pack.prefixes().any { id.startsWith(it) }
        return identifiers.isValid(id)
    }

    private fun credit(at: VatRowPlace): List<VatFinding> {
        val claims = at.row.hasAny(at.purchaseCredit())
        val date = at.row.documentDate
        val late = date != null && at.ledger == VatLedgerName.PURCHASES && date > at.month.period.atEndOfMonth()
        val old =
            date != null &&
                claims &&
                date <
                at.month.period
                    .minusMonths(at.pack.main.creditMonths)
                    .atDay(1)
        return listOfNotNull(
            at.finding(VatRules.ROW_CREDIT_PERIOD, late || old, VatRowStructureCheck.DATE),
            at.finding(
                VatRules.ROW_NO_CREDIT,
                claims &&
                    at.pack.main.expenseKinds
                        .any { it.code == at.row.expenseKind },
            ),
        )
    }

    private fun registration(at: VatRowPlace): List<VatFinding> {
        val allowed =
            at.month.registration.salesColumns
                .takeIf { at.ledger == VatLedgerName.SALES }
        val noCredit = if (at.month.registration.credit) emptyList() else at.purchaseCredit()
        val filled = at.def.amountColumns.filterNot { at.row.amount(it).isZero() }
        return filled
            .filter { it in noCredit || (allowed != null && it !in allowed) }
            .mapNotNull { at.finding(VatRules.ROW_REGISTRATION_COLUMNS, true, it) }
    }

    private fun branch(at: VatRowPlace): List<VatFinding> {
        val known =
            at.month.registrant.branches
                .map { it.number }
        val branch = at.row.branch ?: 0
        return listOfNotNull(
            at.finding(VatRules.ROW_BRANCH_UNKNOWN, branch != 0 && known.isNotEmpty() && branch !in known, VatRowStructureCheck.BRANCH),
        )
    }
}

/** Every prefix a partner's VAT number may start with: member states and the others VIES takes. */
internal fun VatPack.prefixes(): List<String> = main.memberStates.map { it.prefix } + main.otherPrefixes.map { it.prefix }
