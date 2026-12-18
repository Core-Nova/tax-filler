package bg.taxfiller.__package__.controller

import bg.taxfiller.__package__.dto.NewNoteDto
import bg.taxfiller.__package__.dto.NoteCountDto
import bg.taxfiller.__package__.dto.NoteDto
import bg.taxfiller.__package__.dto.NoteListDto
import bg.taxfiller.__package__.mapper.NoteDtoMapper
import bg.taxfiller.__package__.service.NoteService
import bg.taxfiller.security.Principal
import bg.taxfiller.security.authz.Requires
import bg.taxfiller.security.authz.ResourceTypes
import jakarta.validation.Valid
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

/**
 * The example endpoints, served under `/v1` (libs/web). `@Requires` is checked by libs/web against the permission
 * catalogue before the handler runs, and the decision is recorded (PV08). `account.manage` stands in until the
 * service has permissions of its own in contracts/permissions/catalogue.yaml.
 */
@RestController
class NoteController(
    private val notes: NoteService,
    private val mapper: NoteDtoMapper,
) {
    @GetMapping("/__short__/me/notes")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun list(principal: Principal): NoteListDto = mapper.toDto(notes.list(principal.subject))

    @PostMapping("/__short__/me/notes")
    @ResponseStatus(HttpStatus.CREATED)
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun create(
        principal: Principal,
        @Valid @RequestBody body: NewNoteDto,
    ): NoteDto = mapper.toDto(notes.create(principal.subject, body.label))

    @GetMapping("/__short__/me/notes/count")
    @Requires("account.manage", resource = ResourceTypes.SELF)
    fun count(principal: Principal): NoteCountDto = NoteCountDto(notes.count(principal.subject))
}
