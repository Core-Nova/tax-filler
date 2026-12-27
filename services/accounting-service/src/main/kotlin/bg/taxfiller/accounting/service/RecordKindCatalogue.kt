package bg.taxfiller.accounting.service

import bg.taxfiller.accounting.model.profile.ProfileStatus
import bg.taxfiller.accounting.model.vat.EntryStatus
import bg.taxfiller.accounting.model.vat.PeriodStatus
import bg.taxfiller.records.RecordLifecycle

/** The lifecycles of the record types this service owns (`GET /v1/record-kinds`), from the machines it enforces. */
class RecordKindCatalogue {
    fun lifecycles(): List<RecordLifecycle> =
        listOf(
            ProfileStatus.MACHINE.lifecycle(ProfileStatus.ACTIVE),
            PeriodStatus.MACHINE.lifecycle(PeriodStatus.OPEN),
            EntryStatus.MACHINE.lifecycle(EntryStatus.DRAFT),
        )
}
