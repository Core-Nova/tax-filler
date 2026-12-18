package bg.taxfiller.engine.controller

import bg.taxfiller.engine.dto.PackChangeDto
import bg.taxfiller.engine.dto.PackRegistryResponse
import bg.taxfiller.engine.dto.PublishReleasedRequest
import bg.taxfiller.engine.dto.PublishUploadRequest
import bg.taxfiller.engine.dto.StatusChangeRequest
import bg.taxfiller.engine.mapper.RegistryMapper
import bg.taxfiller.engine.model.PackChange
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegistryErrors
import bg.taxfiller.engine.model.StatusRequest
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.engine.service.PackPublishService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.util.Base64
import java.util.UUID

/**
 * The pack registry for admins (CY07), `/v1/admin/packs`. Every endpoint declares `admin.rulepacks.publish` (ADMIN,
 * condition `secondApprover`): the decision function demands the second factor and the admin client, and every call is
 * a decision record in the outbox. The four eyes are this service's: a publication or status change waits until a
 * second, different admin approves it.
 */
@RestController
@RequestMapping("/admin/packs")
class PackAdminController(
    private val service: PackPublishService,
    private val packs: RulePacks,
) {
    @GetMapping
    @Requires("admin.rulepacks.publish")
    fun registry(
        @Suppress("UNUSED_PARAMETER") principal: Principal,
    ): PackRegistryResponse = RegistryMapper.registry(service.view())

    @PostMapping("/releases")
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("admin.rulepacks.publish")
    fun publishReleased(
        principal: Principal,
        @RequestBody body: PublishReleasedRequest,
    ): PackChangeDto {
        val key = packs.key(body.country, body.taxYear)
        val dates = StatusRequest(PackStatus.OPEN, body.opensAt, body.closesAt)
        return dto(service.publishReleased(principal.subject, key, body.packVersion, dates))
    }

    @PostMapping("/uploads")
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("admin.rulepacks.publish")
    fun publishUpload(
        principal: Principal,
        @RequestBody body: PublishUploadRequest,
    ): PackChangeDto {
        val zip =
            try {
                Base64.getDecoder().decode(body.bundle)
            } catch (_: IllegalArgumentException) {
                throw ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, RegistryErrors.BUNDLE_INVALID, "Not a pack", "bundle is not base64")
            }
        val dates = StatusRequest(PackStatus.OPEN, body.opensAt, body.closesAt)
        return dto(service.publishUpload(principal.subject, zip, dates))
    }

    @PostMapping("/{packId}/status")
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("admin.rulepacks.publish")
    fun requestStatus(
        principal: Principal,
        @PathVariable packId: String,
        @RequestBody body: StatusChangeRequest,
    ): PackChangeDto {
        val request = RegistryMapper.statusRequest(body.status, body.opensAt, body.closesAt)
        return dto(service.requestStatus(principal.subject, id(packId, RegistryErrors.PACK_NOT_FOUND), request))
    }

    @PostMapping("/changes/{changeId}/approve")
    @Requires("admin.rulepacks.publish")
    fun approve(
        principal: Principal,
        @PathVariable changeId: String,
    ): PackChangeDto = dto(service.approve(principal.subject, id(changeId, RegistryErrors.CHANGE_NOT_FOUND)))

    @PostMapping("/changes/{changeId}/reject")
    @Requires("admin.rulepacks.publish")
    fun reject(
        principal: Principal,
        @PathVariable changeId: String,
    ): PackChangeDto = dto(service.reject(principal.subject, id(changeId, RegistryErrors.CHANGE_NOT_FOUND)))

    private fun dto(change: PackChange): PackChangeDto = RegistryMapper.change(change, service.pack(change.packId))

    private fun id(
        raw: String,
        notFound: String,
    ): UUID = runCatching { UUID.fromString(raw) }.getOrNull() ?: throw NotFoundException(notFound)
}
