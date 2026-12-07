package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.AbsenceCreateRequest
import bg.taxfiller.identity.dto.AbsenceData
import bg.taxfiller.identity.dto.RecordEnvelope
import bg.taxfiller.identity.dto.RecordPage
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.service.AbsenceService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/**
 * Absences in the caller's active firm (AX04). Every member reads them (`firm.read`); whether the caller may set or
 * remove one is decided in [AbsenceService]: their own, or anyone's with `firm.members.manage`.
 */
@RestController
@RequestMapping("/absences")
class AbsenceController(
    private val absences: AbsenceService,
    private val mapper: FirmMapper,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): RecordPage<AbsenceData> = mapper.absences(absences.list(mapper.caller(jwt)))

    @PostMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: AbsenceCreateRequest,
    ): ResponseEntity<RecordEnvelope<AbsenceData>> {
        val absence = absences.create(mapper.caller(jwt), mapper.toModel(body))
        return ResponseEntity.status(HttpStatus.CREATED).body(mapper.absence(absence))
    }

    @DeleteMapping("/{id}")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun delete(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): ResponseEntity<Void> {
        absences.delete(mapper.caller(jwt), id)
        return ResponseEntity.noContent().build()
    }
}
