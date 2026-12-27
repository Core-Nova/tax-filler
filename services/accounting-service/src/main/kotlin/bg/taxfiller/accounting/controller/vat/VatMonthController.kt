package bg.taxfiller.accounting.controller.vat

import bg.taxfiller.accounting.dto.vat.VatBulkAnswer
import bg.taxfiller.accounting.dto.vat.VatBulkRequest
import bg.taxfiller.accounting.dto.vat.VatImportRequest
import bg.taxfiller.accounting.dto.vat.VatMonthView
import bg.taxfiller.accounting.dto.vat.VatPostedDocument
import bg.taxfiller.accounting.dto.vat.VatPostingBody
import bg.taxfiller.accounting.dto.vat.VatSnapshotList
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.vat.VatDtoMapper
import bg.taxfiller.accounting.model.vat.PostedDocument
import bg.taxfiller.accounting.model.vat.SourceDocument
import bg.taxfiller.accounting.model.vat.VatImport
import bg.taxfiller.accounting.service.CreateRequest
import bg.taxfiller.accounting.service.vat.DocumentPosting
import bg.taxfiller.accounting.service.vat.EntryService
import bg.taxfiller.accounting.service.vat.ImportService
import bg.taxfiller.accounting.service.vat.MonthViewService
import bg.taxfiller.accounting.service.vat.PostingService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** What a month's screen does with the month as a whole: its view, bulk actions, documents, imports and closes. */
@RestController
@RequestMapping("/vat/periods/{id}")
class VatMonthController(
    private val months: MonthViewService,
    private val entries: EntryService,
    private val postings: PostingService,
    private val imports: ImportService,
    private val requests: RequestMapper,
    private val mapper: VatDtoMapper,
) {
    @GetMapping("/view")
    @Requires("accounting.read", resource = "vat_period")
    fun view(
        principal: Principal,
        @PathVariable id: UUID,
    ): VatMonthView = mapper.view(months.view(requests.caller(principal), id))

    @PostMapping("/entries/bulk")
    @Requires("accounting.write", resource = "vat_period")
    fun bulk(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: VatBulkRequest,
    ): VatBulkAnswer {
        val results = entries.bulk(requests.caller(principal), id, body.action!!, body.ids!!)
        val failed = results.count { it.problem != null }
        return VatBulkAnswer(results.size - failed, failed, results)
    }

    /** Puts a confirmed document into the ledgers as drafts; `dryRun` only shows tax-engine's proposal. */
    @PostMapping("/postings")
    @Requires("accounting.write", resource = "vat_period")
    fun post(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: VatPostingBody,
    ): VatPostedDocument {
        val caller = requests.caller(principal)
        val posting = DocumentPosting(id, SourceDocument(body.documentId!!, body.documentVersion!!), mapper.posting(body))
        if (body.dryRun == true) return mapper.posted(PostedDocument(postings.propose(caller, posting), emptyList()))
        val request = CreateRequest(requests.key(idempotencyKey), requests.text(body))
        return mapper.posted(postings.post(caller, request, posting))
    }

    /** Reads another program's files of the month into its ledgers; the same package twice is 409 `duplicate`. */
    @PostMapping("/imports")
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("accounting.write", resource = "vat_period")
    fun import(
        principal: Principal,
        @PathVariable id: UUID,
        @Valid @RequestBody body: VatImportRequest,
    ): VatImport = imports.import(requests.caller(principal), id, body.files!!)

    @GetMapping("/snapshots")
    @Requires("accounting.read", resource = "vat_period")
    fun snapshots(
        principal: Principal,
        @PathVariable id: UUID,
    ): VatSnapshotList = VatSnapshotList(months.snapshots(requests.caller(principal), id).map(mapper::snapshot))

    /** One file of one close, byte for byte as tax-engine made it. */
    @GetMapping("/snapshots/{revision}/files/{name}", produces = [MediaType.APPLICATION_OCTET_STREAM_VALUE])
    @Requires("accounting.read", resource = "vat_period")
    fun file(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable revision: Int,
        @PathVariable name: String,
    ): ResponseEntity<ByteArray> {
        val file = months.file(requests.caller(principal), id, revision, name)
        val disposition = ContentDisposition.attachment().filename(file.name).build()
        return ResponseEntity
            .ok()
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
            .cacheControl(CacheControl.noStore())
            .body(file.content)
    }
}
