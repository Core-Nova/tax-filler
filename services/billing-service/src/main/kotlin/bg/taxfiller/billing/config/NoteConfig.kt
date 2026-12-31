package bg.taxfiller.billing.config

import bg.taxfiller.billing.event.BillingEventRecorder
import bg.taxfiller.billing.mapper.NoteDtoMapper
import bg.taxfiller.billing.service.BillingSettingsService
import bg.taxfiller.billing.service.ExtraWorkBilling
import bg.taxfiller.billing.service.InvoiceIssuedNotice
import bg.taxfiller.billing.service.InvoiceLines
import bg.taxfiller.billing.service.InvoiceNoteService
import bg.taxfiller.billing.service.InvoiceNotes
import bg.taxfiller.billing.service.InvoiceSettlement
import bg.taxfiller.billing.service.IssueInputs
import bg.taxfiller.billing.service.NoteAnnouncements
import bg.taxfiller.billing.service.NoteParts
import bg.taxfiller.billing.service.RecordCore
import bg.taxfiller.billing.service.RecordTransitionService
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring of the credit and debit note routes (V50); the notes themselves are wired with the invoices ([BillingConfig]). */
@Configuration
class NoteConfig {
    @Bean
    @Suppress("LongParameterList") // wiring: every collaborator is a bean
    fun noteParts(
        notes: InvoiceNotes,
        transitions: RecordTransitionService,
        settlement: InvoiceSettlement,
        extraWork: ExtraWorkBilling,
        lines: InvoiceLines,
        settings: BillingSettingsService,
        inputs: IssueInputs,
    ): NoteParts = NoteParts(notes, transitions, settlement, extraWork, lines, settings, inputs)

    @Bean
    fun noteAnnouncements(
        events: BillingEventRecorder,
        issueNotice: InvoiceIssuedNotice,
    ): NoteAnnouncements = NoteAnnouncements(events, issueNotice)

    @Bean
    fun invoiceNoteService(
        core: RecordCore,
        parts: NoteParts,
        announce: NoteAnnouncements,
        json: ObjectMapper,
    ): InvoiceNoteService = InvoiceNoteService(core, parts, announce, json)

    @Bean
    fun noteDtoMapper(json: ObjectMapper): NoteDtoMapper = NoteDtoMapper(json)
}
