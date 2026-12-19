package bg.taxfiller.admin.controller

import bg.taxfiller.admin.dto.AdminHelpArticleListDto
import bg.taxfiller.admin.dto.AdminSupportRequestDto
import bg.taxfiller.admin.dto.AdminSupportRequestListDto
import bg.taxfiller.admin.dto.HelpArticleChangeDto
import bg.taxfiller.admin.dto.HelpArticleDto
import bg.taxfiller.admin.dto.HelpArticleListDto
import bg.taxfiller.admin.dto.NewHelpArticleDto
import bg.taxfiller.admin.dto.NewSupportRequestDto
import bg.taxfiller.admin.dto.SupportReplyBodyDto
import bg.taxfiller.admin.dto.SupportRequestDto
import bg.taxfiller.admin.dto.SupportRequestListDto
import bg.taxfiller.admin.mapper.HelpSupportDtoMapper
import bg.taxfiller.admin.model.ArticleStatus
import bg.taxfiller.admin.service.HelpArticleAdminService
import bg.taxfiller.admin.service.HelpArticleReadService
import bg.taxfiller.admin.service.SupportInboxService
import bg.taxfiller.admin.service.SupportRequestService
import bg.taxfiller.admin.service.SupportResources
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.NoPermission
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

/** Published help articles for the app (OP08); 404 while `support.help_center` is off (flag gate in config). */
@RestController
@RequestMapping("/help/articles")
class HelpArticleController(
    private val articles: HelpArticleReadService,
    private val mapper: HelpSupportDtoMapper,
) {
    @GetMapping
    @NoPermission("published help articles: reference text for everyone, no user data")
    fun list(
        @RequestParam(required = false) lang: String?,
        @RequestParam(required = false) q: String?,
    ): HelpArticleListDto = HelpArticleListDto(articles.published(lang, q).map(mapper::toSummaryDto))

    @GetMapping("/{slug}")
    @NoPermission("published help articles: reference text for everyone, no user data")
    fun one(
        @PathVariable slug: String,
        @RequestParam(required = false) lang: String?,
    ): HelpArticleDto = mapper.toDto(articles.published(slug, lang))
}

/** A person's own support requests (OP08): `account.manage` on the caller's own data, in person. */
@RestController
@RequestMapping("/support/requests")
class SupportRequestController(
    private val requests: SupportRequestService,
    private val mapper: HelpSupportDtoMapper,
) {
    @GetMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(principal: Principal): SupportRequestListDto = SupportRequestListDto(requests.own(principal).map(mapper::toOwnerDto))

    @PostMapping
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun create(
        principal: Principal,
        @RequestBody body: NewSupportRequestDto,
    ): ResponseEntity<SupportRequestDto> =
        ResponseEntity.status(HttpStatus.CREATED).body(mapper.toOwnerDto(requests.create(principal, body.category, body.message)))

    @GetMapping("/{id}")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun one(
        principal: Principal,
        @PathVariable id: String,
    ): SupportRequestDto = mapper.toOwnerDto(requests.own(principal, id))
}

/** Article editing (OP08): `help.articles.write`, which only ADMIN holds, in person with a second factor. */
@RestController
@RequestMapping("/admin/help/articles")
class AdminHelpArticleController(
    private val articles: HelpArticleAdminService,
    private val mapper: HelpSupportDtoMapper,
) {
    @GetMapping
    @Requires("help.articles.write")
    fun list(): AdminHelpArticleListDto = AdminHelpArticleListDto(articles.all().map(mapper::toSummaryDto))

    @PostMapping
    @Requires("help.articles.write")
    fun create(
        principal: Principal,
        @RequestBody body: NewHelpArticleDto,
    ): ResponseEntity<HelpArticleDto> =
        ResponseEntity.status(HttpStatus.CREATED).body(mapper.toDto(articles.create(principal, mapper.toDraft(body))))

    @GetMapping("/{id}")
    @Requires("help.articles.write")
    fun one(
        @PathVariable id: String,
    ): HelpArticleDto = mapper.toDto(articles.one(id))

    @PutMapping("/{id}")
    @Requires("help.articles.write")
    fun change(
        principal: Principal,
        @PathVariable id: String,
        @RequestBody body: HelpArticleChangeDto,
    ): HelpArticleDto = mapper.toDto(articles.change(principal, id, mapper.toText(body)))

    @PostMapping("/{id}/publish")
    @Requires("help.articles.write")
    fun publish(
        principal: Principal,
        @PathVariable id: String,
    ): HelpArticleDto = mapper.toDto(articles.setStatus(principal, id, ArticleStatus.PUBLISHED))

    @PostMapping("/{id}/unpublish")
    @Requires("help.articles.write")
    fun unpublish(
        principal: Principal,
        @PathVariable id: String,
    ): HelpArticleDto = mapper.toDto(articles.setStatus(principal, id, ArticleStatus.DRAFT))
}

/**
 * The support inbox (OP08): `support.inbox`, which SUPPORT and ADMIN hold, in person with a second factor. A route on one
 * request decides on that request, owned by the person who sent it, so the decision record names their account.
 */
@RestController
@RequestMapping("/admin/support/requests")
class AdminSupportController(
    private val inbox: SupportInboxService,
    private val mapper: HelpSupportDtoMapper,
) {
    @GetMapping
    @Requires("support.inbox")
    fun list(
        @RequestParam(required = false) status: String?,
    ): AdminSupportRequestListDto = AdminSupportRequestListDto(inbox.inbox(status).map(mapper::toStaffDto))

    @GetMapping("/{id}")
    @Requires("support.inbox", resource = SupportResources.SUPPORT_REQUEST)
    fun one(
        @PathVariable id: String,
    ): AdminSupportRequestDto = mapper.toStaffDto(inbox.one(id))

    @PostMapping("/{id}/replies")
    @Requires("support.inbox", resource = SupportResources.SUPPORT_REQUEST)
    fun reply(
        principal: Principal,
        @PathVariable id: String,
        @RequestBody body: SupportReplyBodyDto,
    ): AdminSupportRequestDto = mapper.toStaffDto(inbox.reply(principal, id, body.message))

    @PostMapping("/{id}/close")
    @Requires("support.inbox", resource = SupportResources.SUPPORT_REQUEST)
    fun close(
        principal: Principal,
        @PathVariable id: String,
    ): AdminSupportRequestDto = mapper.toStaffDto(inbox.close(principal, id))
}
