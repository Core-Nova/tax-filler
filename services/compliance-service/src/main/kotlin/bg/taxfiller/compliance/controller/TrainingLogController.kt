package bg.taxfiller.compliance.controller

import bg.taxfiller.compliance.dto.TrainingEntryData
import bg.taxfiller.compliance.dto.TrainingEntryDto
import bg.taxfiller.compliance.dto.TrainingListParams
import bg.taxfiller.compliance.dto.TrainingPage
import bg.taxfiller.compliance.mapper.TrainingDtoMapper
import bg.taxfiller.compliance.service.TrainingCommand
import bg.taxfiller.compliance.service.TrainingLogService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** The staff AML training log (`/v1/training-log`): list, log a training, delete an entry (partner). */
@RestController
@RequestMapping("/training-log")
class TrainingLogController(
    private val records: RecordEndpoints,
    private val training: TrainingLogService,
    private val mapper: TrainingDtoMapper,
) {
    @GetMapping
    @Requires("aml.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: TrainingListParams,
    ): TrainingPage = mapper.page(training.list(records.mapper.caller(principal), mapper.filter(params), mapper.page(params)))

    @PostMapping
    @Requires("aml.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: TrainingEntryData,
    ): ResponseEntity<TrainingEntryDto> {
        val command = TrainingCommand(records.key(idempotencyKey), records.mapper.requestText(body), mapper.newEntry(body))
        val entry = training.create(records.mapper.caller(principal), command)
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.entry(entry))
    }

    @DeleteMapping("/{id}")
    @Requires("aml.approve", resource = "training_entry")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
    ): ResponseEntity<Void> {
        training.delete(records.mapper.caller(principal), id)
        return ResponseEntity.noContent().build()
    }
}
