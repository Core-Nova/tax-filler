package bg.taxfiller.billing.controller

import bg.taxfiller.billing.dto.CreditNoteInput
import bg.taxfiller.billing.dto.DebitNoteInput
import bg.taxfiller.billing.dto.InvoiceData
import bg.taxfiller.billing.mapper.NoteDtoMapper
import bg.taxfiller.billing.model.InvoiceKind
import bg.taxfiller.billing.model.ValidationFailedException
import bg.taxfiller.billing.service.InvoiceNoteService
import bg.taxfiller.billing.service.NoteCommand
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Credit notes, in full or in part, and debit notes to an issued invoice (V50); each answers the note it made. */
@RestController
@RequestMapping("/invoices/{id}")
class InvoiceNoteController(
    private val records: RecordEndpoints,
    private val notes: InvoiceNoteService,
    private val mapper: NoteDtoMapper,
) {
    @PostMapping("/credit-notes")
    @Requires("invoice.credit", resource = "invoice")
    fun credit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: CreditNoteInput,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> {
        if (body.amount != null && body.lines != null) throw ValidationFailedException("amount", "one_of")
        val command =
            NoteCommand(
                records.change(Target(InvoiceKind, principal, id), ifMatch),
                records.key(idempotencyKey),
                text(id, body),
                mapper.input(body),
            )
        return records.created(notes.credit(command, mapper.ask(body), body.amount?.currency), InvoiceData::class.java)
    }

    @PostMapping("/debit-notes")
    @Requires("invoice.issue", resource = "invoice")
    fun debit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: DebitNoteInput,
    ): ResponseEntity<RecordEnvelope<InvoiceData>> {
        val command =
            NoteCommand(
                records.change(Target(InvoiceKind, principal, id), ifMatch),
                records.key(idempotencyKey),
                text(id, body),
                mapper.input(body),
            )
        return records.created(notes.debit(command, mapper.lines(body)), InvoiceData::class.java)
    }

    /** The request as sent with the invoice it names, so a key used for another invoice is refused. */
    private fun text(
        id: UUID,
        body: Any,
    ): String = "$id:${records.mapper.requestText(body)}"
}
