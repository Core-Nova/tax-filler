package bg.taxfiller.accounting.controller.corporate

import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.corporate.CorporateSnapshotDetail
import bg.taxfiller.accounting.dto.corporate.CorporateSnapshotList
import bg.taxfiller.accounting.dto.corporate.CorporateYearData
import bg.taxfiller.accounting.dto.corporate.CorporateYearView
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.corporate.CorporateDtoMapper
import bg.taxfiller.accounting.service.corporate.CorporateYearMoves
import bg.taxfiller.accounting.service.corporate.CorporateYearReads
import bg.taxfiller.accounting.service.corporate.CorporateYearService
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The work inside one tax year: its view, the computation, the registers of the year before and the closes. */
@RestController
@RequestMapping("/corporate/years/{id}")
class CorporateWorkController(
    private val years: CorporateYearService,
    private val moves: CorporateYearMoves,
    private val reads: CorporateYearReads,
    private val requests: RequestMapper,
    private val mapper: CorporateDtoMapper,
) {
    @GetMapping("/view")
    @Requires("accounting.read", resource = "corporate_year")
    fun view(
        principal: Principal,
        @PathVariable id: UUID,
    ): CorporateYearView = mapper.view(reads.view(requests.caller(principal), id))

    @PostMapping("/compute")
    @Requires("accounting.write", resource = "corporate_year")
    fun compute(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> = ok(mapper.year(moves.compute(requests.caller(principal), id, ifMatch)))

    @PostMapping("/carry")
    @Requires("accounting.write", resource = "corporate_year")
    fun carry(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<CorporateYearData>> = ok(mapper.year(years.carry(requests.caller(principal), id, ifMatch)))

    @GetMapping("/snapshots")
    @Requires("accounting.read", resource = "corporate_year")
    fun snapshots(
        principal: Principal,
        @PathVariable id: UUID,
    ): CorporateSnapshotList = CorporateSnapshotList(reads.snapshots(requests.caller(principal), id).map(mapper::snapshot))

    @GetMapping("/snapshots/{revision}")
    @Requires("accounting.read", resource = "corporate_year")
    fun snapshot(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable revision: Int,
    ): CorporateSnapshotDetail = mapper.detail(reads.snapshot(requests.caller(principal), id, revision))
}
