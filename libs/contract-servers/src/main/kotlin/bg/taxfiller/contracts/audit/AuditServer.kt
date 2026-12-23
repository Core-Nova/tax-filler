// GENERATED from contracts/openapi/audit.yaml by scripts/contract-servers.mjs.
// Do not edit: change the contract and run `pnpm contracts:servers`.
package bg.taxfiller.contracts.audit

import org.springframework.format.annotation.DateTimeFormat
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RequestParam
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

// Not generated (implement these by hand):
//   GET /actuator/health/liveness (healthLive): outside /v1 (framework or @Unversioned)
//   GET /version (version): outside /v1 (framework or @Unversioned)

/** `GET /v1/audit/firm` of audit-service (`listFirmAccess`). */
interface ListFirmAccessEndpoint {
    @Suppress("LongParameterList") // the contract has this many parameters
    @GetMapping("/audit/firm")
    fun listFirmAccess(
        @RequestParam("clientId", required = false) clientId: UUID?,
        @RequestParam("actorId", required = false) actorId: String?,
        @RequestParam("permission", required = false) permission: String?,
        @RequestParam("result", required = false) result: String?,
        @RequestParam("from", required = false) from: Instant?,
        @RequestParam("to", required = false) to: Instant?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): AccessPage
}

/** `GET /v1/audit/me` of audit-service (`listMyDataAccess`). */
interface ListMyDataAccessEndpoint {
    @GetMapping("/audit/me")
    fun listMyDataAccess(
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): AccessPage
}

/** `GET /v1/audit/admin` of audit-service (`listStaffActions`). */
interface ListStaffActionsEndpoint {
    @GetMapping("/audit/admin")
    fun listStaffActions(
        @RequestParam("staffId", required = false) staffId: String?,
        @RequestParam("permission", required = false) permission: String?,
        @RequestParam("cursor", required = false) cursor: String?,
        @RequestParam("limit", required = false) limit: Int?,
    ): AccessPage
}

/** `GET /v1/audit/chain/{day}` of audit-service (`verifyAuditChain`). */
interface VerifyAuditChainEndpoint {
    @GetMapping("/audit/chain/{day}")
    fun verifyAuditChain(
        @PathVariable("day") @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) day: LocalDate,
    ): ChainReport
}
