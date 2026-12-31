package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.ActiveFirmRequest
import bg.taxfiller.identity.dto.FirmCreateRequest
import bg.taxfiller.identity.dto.FirmDto
import bg.taxfiller.identity.dto.FirmPatchRequest
import bg.taxfiller.identity.dto.MyFirmsDto
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.mapper.LegalAcceptanceMapper
import bg.taxfiller.identity.service.FirmCreationService
import bg.taxfiller.identity.service.FirmService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/** Firms (AX04): create one, read and change the active firm's settings. */
@RestController
@RequestMapping("/firms")
class FirmController(
    private val firms: FirmService,
    private val creation: FirmCreationService,
    private val mapper: FirmMapper,
) {
    @PostMapping
    @Requires("firm.create", resource = ResourceTypes.SELF)
    fun create(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: FirmCreateRequest,
    ): ResponseEntity<FirmDto> {
        val accepted = LegalAcceptanceMapper.toModel(body.acceptances)
        val firm = creation.create(UUID.fromString(jwt.subject), mapper.toModel(body), accepted)
        return ResponseEntity.status(HttpStatus.CREATED).eTag(firm.version.toString()).body(mapper.toDto(firm))
    }

    @GetMapping("/current")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun current(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<FirmDto> {
        val firm = firms.current(mapper.caller(jwt))
        return ResponseEntity.ok().eTag(firm.version.toString()).body(mapper.toDto(firm))
    }

    @PatchMapping("/current", consumes = ["application/merge-patch+json", "application/json"])
    @Requires("firm.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun change(
        @AuthenticationPrincipal jwt: Jwt,
        @RequestHeader("If-Match") ifMatch: String,
        @Valid @RequestBody body: FirmPatchRequest,
    ): ResponseEntity<FirmDto> {
        val firm = firms.change(mapper.caller(jwt), mapper.toModel(body), mapper.version(ifMatch)!!)
        return ResponseEntity.ok().eTag(firm.version.toString()).body(mapper.toDto(firm))
    }
}

/** The signed-in person's firms (AX04): list them and choose the active one (the next token refresh carries it). */
@RestController
@RequestMapping("/users/me")
class MyFirmsController(
    private val firms: FirmService,
    private val mapper: FirmMapper,
) {
    @GetMapping("/firms")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun mine(
        @AuthenticationPrincipal jwt: Jwt,
    ): MyFirmsDto = mapper.toDto(firms.mine(UUID.fromString(jwt.subject)))

    @PostMapping("/active-firm")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun switch(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: ActiveFirmRequest,
    ): ResponseEntity<Void> {
        firms.switchTo(UUID.fromString(jwt.subject), runCatching { UUID.fromString(body.firmId) }.getOrNull())
        return ResponseEntity.noContent().build()
    }
}
