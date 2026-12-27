package bg.taxfiller.accounting.controller.payroll

import bg.taxfiller.accounting.controller.ok
import bg.taxfiller.accounting.dto.payroll.PayrollDeclarationData
import bg.taxfiller.accounting.dto.payroll.PayrollInputList
import bg.taxfiller.accounting.dto.payroll.PayrollRunData
import bg.taxfiller.accounting.dto.payroll.PayrollRunView
import bg.taxfiller.accounting.dto.payroll.PayrollSnapshotList
import bg.taxfiller.accounting.dto.payroll.PayslipDetail
import bg.taxfiller.accounting.dto.payroll.PayslipList
import bg.taxfiller.accounting.mapper.RequestMapper
import bg.taxfiller.accounting.mapper.payroll.RunDtoMapper
import bg.taxfiller.accounting.model.payroll.RunInput
import bg.taxfiller.accounting.service.payroll.RunMoves
import bg.taxfiller.accounting.service.payroll.RunReads
import bg.taxfiller.accounting.service.payroll.RunService
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** What a payroll month holds: its computation, the numbers entered per contract, payslips, declarations and closes. */
@RestController
@RequestMapping("/payroll/runs/{id}")
class PayrollMonthController(
    private val runs: RunService,
    private val moves: RunMoves,
    private val reads: RunReads,
    private val requests: RequestMapper,
    private val mapper: RunDtoMapper,
) {
    @GetMapping("/view")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun view(
        principal: Principal,
        @PathVariable id: UUID,
    ): PayrollRunView = mapper.view(reads.view(requests.caller(principal), id))

    @PostMapping("/compute")
    @Requires("accounting.payroll.write", resource = "payroll_run")
    fun compute(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> = ok(mapper.run(moves.compute(requests.caller(principal), id, ifMatch)))

    @GetMapping("/inputs")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun inputs(
        principal: Principal,
        @PathVariable id: UUID,
    ): PayrollInputList = PayrollInputList(reads.inputs(requests.caller(principal), id))

    @PutMapping("/inputs/{contractId}")
    @Requires("accounting.payroll.write", resource = "payroll_run")
    fun enter(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable contractId: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody body: RunInput,
    ): ResponseEntity<RecordEnvelope<PayrollRunData>> =
        ok(mapper.run(runs.enter(requests.caller(principal), id, ifMatch, contractId, body)))

    @GetMapping("/payslips")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun payslips(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) revision: Int?,
    ): PayslipList = mapper.payslips(reads.result(requests.caller(principal), id, revision))

    /** The decision is made on the person too, so the access record names whose pay was read. */
    @GetMapping("/payslips/{ref}")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun payslip(
        principal: Principal,
        @PathVariable id: UUID,
        @PathVariable ref: UUID,
        @RequestParam(required = false) revision: Int?,
    ): PayslipDetail {
        val (shown, slip) = reads.payslip(requests.caller(principal), id, ref, revision)
        return mapper.payslip(shown, slip)
    }

    @GetMapping("/declarations")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun declarations(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestParam(required = false) revision: Int?,
    ): PayrollDeclarationData = mapper.declarations(reads.result(requests.caller(principal), id, revision))

    @GetMapping("/snapshots")
    @Requires("accounting.payroll.read", resource = "payroll_run")
    fun snapshots(
        principal: Principal,
        @PathVariable id: UUID,
    ): PayrollSnapshotList = PayrollSnapshotList(reads.snapshots(requests.caller(principal), id).map(mapper::snapshot))
}
