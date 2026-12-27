package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.RecordTypes
import bg.taxfiller.accounting.model.books.AccountStatus
import bg.taxfiller.accounting.model.books.AssetStatus
import bg.taxfiller.accounting.model.books.BookPeriodKind
import bg.taxfiller.accounting.model.books.JournalStatus
import bg.taxfiller.accounting.model.books.MovementStatus
import bg.taxfiller.accounting.model.corporate.CorporateYearStatus
import bg.taxfiller.accounting.model.month.MonthStatus
import bg.taxfiller.accounting.model.payroll.PersonStatus
import bg.taxfiller.accounting.model.payroll.RecordedStatus
import bg.taxfiller.accounting.model.payroll.RunStatus
import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.records.RecordLifecycle

/** The lifecycles of the record types this service owns (`GET /v1/record-kinds`), from the machines it enforces. */
class RecordKindCatalogue {
    /** With [payroll], [books] and [corporate] also their records: a firm without the flag hears nothing of them. */
    fun lifecycles(
        payroll: Boolean,
        books: Boolean,
        corporate: Boolean,
    ): List<RecordLifecycle> =
        VAT + (if (payroll) PAYROLL else emptyList()) + (if (books) BOOKS else emptyList()) +
            (if (corporate) CORPORATE else emptyList())

    private companion object {
        val VAT =
            listOf(
                ProfileStatus.MACHINE.lifecycle(ProfileStatus.ACTIVE),
                PeriodStatus.MACHINE.lifecycle(PeriodStatus.OPEN),
                EntryStatus.MACHINE.lifecycle(EntryStatus.DRAFT),
            )
        val PAYROLL =
            listOf(PersonStatus.MACHINE.lifecycle(PersonStatus.ACTIVE)) +
                listOf(RecordTypes.PAYROLL_CONTRACT, RecordTypes.PAYROLL_ABSENCE, RecordTypes.PAYROLL_CIVIL_PAYMENT)
                    .map { RecordedStatus.machine(it).lifecycle(RecordedStatus.RECORDED) } +
                RunStatus.MACHINE.lifecycle(MonthStatus.OPEN)
        val BOOKS =
            listOf(
                AccountStatus.MACHINE.lifecycle(AccountStatus.ACTIVE),
                JournalStatus.MACHINE.lifecycle(JournalStatus.DRAFT),
                MovementStatus.MACHINE.lifecycle(MovementStatus.OPEN),
                AssetStatus.MACHINE.lifecycle(AssetStatus.ACTIVE),
            ) + BookPeriodKind.entries.map { it.machine.lifecycle(MonthStatus.OPEN) }

        val CORPORATE = listOf(CorporateYearStatus.MACHINE.lifecycle(MonthStatus.OPEN))
    }
}
