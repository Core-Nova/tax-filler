package bg.taxfiller.identity.controller

import bg.taxfiller.identity.dto.PhoneCodeRequest
import bg.taxfiller.identity.dto.PhoneCodeSentDto
import bg.taxfiller.identity.dto.PhoneNumberRequest
import bg.taxfiller.identity.dto.PhoneStatusDto
import bg.taxfiller.identity.mapper.AdminMapper
import bg.taxfiller.identity.mapper.PhoneMapper
import bg.taxfiller.identity.service.PhoneNumberService
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.CacheControl
import org.springframework.http.ResponseEntity
import org.springframework.security.core.annotation.AuthenticationPrincipal
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RestController

/**
 * The account's phone number (AF21), by the owner in person (`account.manage` on SELF, as the e-mail change). Setting a
 * number needs a recent sign-in of the token's session (`sid`); the code, a resend and the removal do not. Every answer
 * is `Cache-Control: no-store`: it may carry the number.
 */
@RestController
class PhoneNumberController(
    private val phones: PhoneNumberService,
    private val mapper: PhoneMapper,
    private val ids: AdminMapper,
) {
    @GetMapping("/users/me/phone")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun phone(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<PhoneStatusDto> = noStore(mapper.toDto(phones.status(ids.self(jwt))))

    @PutMapping("/users/me/phone")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun setPhone(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: PhoneNumberRequest,
    ): ResponseEntity<PhoneCodeSentDto> {
        val sent = phones.start(ids.self(jwt), jwt.getClaimAsString(SID), body.number!!)
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(mapper.toDto(sent))
    }

    @PostMapping("/users/me/phone/code")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun resendCode(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<PhoneCodeSentDto> =
        ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(mapper.toDto(phones.resend(ids.self(jwt))))

    @PostMapping("/users/me/phone/confirm")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun confirmPhone(
        @AuthenticationPrincipal jwt: Jwt,
        @Valid @RequestBody body: PhoneCodeRequest,
    ): ResponseEntity<PhoneStatusDto> = noStore(mapper.toDto(phones.confirm(ids.self(jwt), body.code!!)))

    @DeleteMapping("/users/me/phone")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun removePhone(
        @AuthenticationPrincipal jwt: Jwt,
    ): ResponseEntity<Void> {
        phones.remove(ids.self(jwt))
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build()
    }

    private fun <T> noStore(body: T): ResponseEntity<T> = ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body)

    private companion object {
        const val SID = "sid"
    }
}
