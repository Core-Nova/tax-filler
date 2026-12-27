package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.RecordTypes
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
    /** With [payroll] also its records: a firm without the flag hears nothing of them. */
    fun lifecycles(payroll: Boolean): List<RecordLifecycle> = if (payroll) BOOKS + PAYROLL else BOOKS

    private companion object {
        val BOOKS =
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
    }
}
