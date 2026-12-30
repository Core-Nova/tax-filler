package bg.taxfiller.compliance.controller

import bg.taxfiller.compliance.dto.AmlFileData
import bg.taxfiller.compliance.dto.AmlHoldInput
import bg.taxfiller.compliance.dto.AmlRetentionInput
import bg.taxfiller.compliance.dto.AmlRoundList
import bg.taxfiller.compliance.model.AmlFileKind
import bg.taxfiller.compliance.service.AmlRetentionService
import bg.taxfiller.compliance.service.AmlRounds
import bg.taxfiller.compliance.service.LongerRetention
import bg.taxfiller.records.RecordEnvelope
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import jakarta.validation.Valid
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** What an AML file keeps and for how long: its earlier review rounds, a later end date and the partner's hold. */
@RestController
@RequestMapping("/aml-files/{id}")
class AmlRetentionController(
    private val records: RecordEndpoints,
    private val retention: AmlRetentionService,
    private val rounds: AmlRounds,
) {
    @GetMapping("/rounds")
    @Requires("aml.read", resource = "aml_file")
    fun rounds(
        principal: Principal,
        @PathVariable id: UUID,
    ): AmlRoundList = records.mapper.rounds(rounds.list(records.mapper.caller(principal), id))

    @PutMapping("/retention")
    @Requires("aml.approve", resource = "aml_file")
    fun lengthen(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AmlRetentionInput,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> {
        val wish = LongerRetention(body.reason!!, body.keepUntil, body.countFrom)
        return records.ok(retention.lengthen(target(principal, id, ifMatch), wish), AmlFileData::class.java)
    }

    @PutMapping("/hold")
    @Requires("aml.approve", resource = "aml_file")
    fun hold(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: AmlHoldInput,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> =
        records.ok(retention.hold(target(principal, id, ifMatch), body.reason!!), AmlFileData::class.java)

    @DeleteMapping("/hold")
    @Requires("aml.approve", resource = "aml_file")
    fun lift(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<RecordEnvelope<AmlFileData>> = records.ok(retention.lift(target(principal, id, ifMatch)), AmlFileData::class.java)

    private fun target(
        principal: Principal,
        id: UUID,
        ifMatch: String?,
    ) = records.change(Target(AmlFileKind, principal, id), ifMatch)
}
