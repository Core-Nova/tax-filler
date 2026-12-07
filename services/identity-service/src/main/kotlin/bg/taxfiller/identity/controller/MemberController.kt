package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.MemberData
import bg.taxfiller.identity.dto.MemberPatchRequest
import bg.taxfiller.identity.dto.RecordEnvelope
import bg.taxfiller.identity.dto.RecordPage
import bg.taxfiller.identity.dto.TransitionRequest
import bg.taxfiller.identity.mapper.FirmMapper
import bg.taxfiller.identity.service.MemberService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

/** Members of the caller's active firm (AX04): every member reads them; the partner changes and (de)activates them. */
@RestController
@RequestMapping("/members")
class MemberController(
    private val members: MemberService,
    private val mapper: FirmMapper,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        @AuthenticationPrincipal jwt: Jwt,
    ): RecordPage<MemberData> {
        val caller = mapper.caller(jwt)
        return mapper.members(members.list(caller), caller)
    }

    @GetMapping("/{id}")
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun get(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
    ): RecordEnvelope<MemberData> {
        val caller = mapper.caller(jwt)
        return mapper.member(members.get(caller, id), caller)
    }

    @PatchMapping("/{id}", consumes = ["application/merge-patch+json", "application/json"])
    @Requires("firm.members.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun change(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @Valid @RequestBody body: MemberPatchRequest,
    ): RecordEnvelope<MemberData> {
        val caller = mapper.caller(jwt)
        return mapper.member(members.change(caller, id, mapper.toModel(body), mapper.version(ifMatch)), caller)
    }

    @PostMapping("/{id}/transitions")
    @Requires("firm.members.manage", resource = ResourceTypes.ACTIVE_FIRM)
    fun transition(
        @AuthenticationPrincipal jwt: Jwt,
        @PathVariable id: String,
        @Valid @RequestBody body: TransitionRequest,
    ): RecordEnvelope<MemberData> {
        val caller = mapper.caller(jwt)
        val handoverTo = body.input?.get("handoverTo") as? String
        return mapper.member(members.transition(caller, id, body.to, handoverTo), caller)
    }
}
