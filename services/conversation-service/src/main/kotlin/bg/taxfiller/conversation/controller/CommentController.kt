package bg.taxfiller.conversation.controller

import bg.taxfiller.conversation.dto.Comment
import bg.taxfiller.conversation.dto.CommentInput
import bg.taxfiller.conversation.dto.CommentListParams
import bg.taxfiller.conversation.dto.CommentPage
import bg.taxfiller.conversation.mapper.CommentDtoMapper
import bg.taxfiller.conversation.model.RecordQuery
import bg.taxfiller.conversation.service.CommentCommand
import bg.taxfiller.conversation.service.CommentService
import bg.taxfiller.records.IfMatch
import bg.taxfiller.records.MergePatch
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import com.fasterxml.jackson.databind.JsonNode
import jakarta.servlet.http.HttpServletRequest
import jakarta.validation.Valid
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PatchMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import java.util.UUID

/**
 * Team comments on any record (`/v1/comments?record=work:job:{id}`): the thread, a new comment with mentions, the
 * author's edit and delete. The record's own read permission is decided by the service that owns it, asked with the
 * caller's token (taken from the request, never stored).
 */
@RestController
@RequestMapping("/comments")
class CommentController(
    private val records: RecordEndpoints,
    private val comments: CommentService,
    private val mapper: CommentDtoMapper,
) {
    @GetMapping
    @Requires("firm.read", resource = ResourceTypes.ACTIVE_FIRM)
    fun list(
        principal: Principal,
        params: CommentListParams,
        request: HttpServletRequest,
    ): CommentPage {
        val page = RecordQuery(limit = params.limit ?: RecordQuery.DEFAULT_LIMIT, cursor = params.cursor)
        return mapper.page(comments.list(records.mapper.caller(principal), params.record, bearer(request), page))
    }

    @PostMapping
    @Requires("comment.write", resource = ResourceTypes.ACTIVE_FIRM)
    fun create(
        principal: Principal,
        @RequestHeader("Idempotency-Key", required = false) idempotencyKey: String?,
        @Valid @RequestBody body: CommentInput,
        request: HttpServletRequest,
    ): ResponseEntity<Comment> {
        val command = CommentCommand(records.key(idempotencyKey), mapper.requestText(body), mapper.newComment(body), bearer(request))
        val view = comments.create(records.mapper.caller(principal), command)
        return ResponseEntity.status(HttpStatus.CREATED).eTag(IfMatch.etag(view.comment.version)).body(mapper.comment(view))
    }

    @PatchMapping("/{id}", consumes = [MergePatch.MEDIA_TYPE, "application/json"])
    @Requires("comment.write", resource = "comment")
    fun edit(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
        @RequestBody patch: JsonNode,
    ): ResponseEntity<Comment> {
        val view = comments.edit(records.mapper.caller(principal), id, ifMatch, mapper.change(patch))
        return ResponseEntity.ok().eTag(IfMatch.etag(view.comment.version)).body(mapper.comment(view))
    }

    @DeleteMapping("/{id}")
    @Requires("comment.write", resource = "comment")
    fun delete(
        principal: Principal,
        @PathVariable id: UUID,
        @RequestHeader("If-Match", required = false) ifMatch: String?,
    ): ResponseEntity<Void> {
        comments.delete(records.mapper.caller(principal), id, ifMatch)
        return ResponseEntity.noContent().build()
    }

    private fun bearer(request: HttpServletRequest): String? =
        request.getHeader(HttpHeaders.AUTHORIZATION)?.takeIf { it.startsWith(BEARER) }?.removePrefix(BEARER)

    private companion object {
        const val BEARER = "Bearer "
    }
}
