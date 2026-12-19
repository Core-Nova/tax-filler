package bg.taxfiller.identity.mapper

import bg.taxfiller.identity.dto.AbsenceCreateRequest
import bg.taxfiller.identity.dto.AbsenceData
import bg.taxfiller.identity.dto.ContactInviteDto
import bg.taxfiller.identity.dto.ContactJoinedDto
import bg.taxfiller.identity.dto.FirmCreateRequest
import bg.taxfiller.identity.dto.FirmDto
import bg.taxfiller.identity.dto.FirmPatchRequest
import bg.taxfiller.identity.dto.InviteData
import bg.taxfiller.identity.dto.MemberData
import bg.taxfiller.identity.dto.MemberPatchRequest
import bg.taxfiller.identity.dto.MyFirmDto
import bg.taxfiller.identity.dto.MyFirmsDto
import bg.taxfiller.identity.dto.RecordActionDto
import bg.taxfiller.identity.dto.RecordEnvelope
import bg.taxfiller.identity.dto.RecordPage
import bg.taxfiller.identity.dto.RecordStatusDto
import bg.taxfiller.identity.model.AbsenceKind
import bg.taxfiller.identity.model.AbsenceRequest
import bg.taxfiller.identity.model.AbsenceView
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.Firm
import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmChange
import bg.taxfiller.identity.model.FirmInvitation
import bg.taxfiller.identity.model.FirmMover
import bg.taxfiller.identity.model.FirmRecordKind
import bg.taxfiller.identity.model.FirmRoleRules
import bg.taxfiller.identity.model.InviteKind
import bg.taxfiller.identity.model.MemberChange
import bg.taxfiller.identity.model.MemberKind
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.identity.model.MyFirm
import bg.taxfiller.identity.model.NewFirm
import bg.taxfiller.security.TokenClaims
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.stereotype.Component
import java.time.Instant
import java.util.UUID

/**
 * Pure conversions for firm tenancy (AX04): token to [FirmCaller], requests to models, models to the record envelope
 * of the firm workspace with the actions this caller may take now.
 */
@Component
class FirmMapper {
    /** The caller in their active firm; `@Requires(resource = ACTIVE_FIRM)` already made sure the token has one. */
    fun caller(jwt: Jwt): FirmCaller {
        val principal = TokenClaims.principal(jwt.claims)
        val firm = principal.ws?.let { runCatching { UUID.fromString(it) }.getOrNull() } ?: throw NotFoundException("firm_not_found")
        return FirmCaller(UUID.fromString(jwt.subject), firm, principal.wsRoles)
    }

    /** The version in `If-Match` (`3`, `"3"` or `W/"3"`); null when the header is absent, 400 `if_match_invalid` when unreadable. */
    fun version(ifMatch: String?): Int? {
        if (ifMatch == null) return null
        return ifMatch
            .trim()
            .removePrefix("W/")
            .trim('"')
            .toIntOrNull() ?: throw ProblemException(HttpStatus.BAD_REQUEST, "if_match_invalid", "If-Match must be the record version")
    }

    fun toModel(body: FirmCreateRequest): NewFirm =
        NewFirm(body.name.trim(), body.defaultLanguage ?: DEFAULT_LANGUAGE, body.timezone ?: DEFAULT_ZONE, body.mailDomain?.lowercase())

    fun toModel(body: FirmPatchRequest): FirmChange = FirmChange(body.name?.trim(), body.defaultLanguage, body.timezone)

    fun toModel(body: MemberPatchRequest): MemberChange = MemberChange(body.roles?.toSet(), body.team)

    /** An id that is not a UUID becomes the nil UUID, which names no record (404 or 400 from the service). */
    fun toModel(body: AbsenceCreateRequest): AbsenceRequest =
        AbsenceRequest(idOf(body.membershipId), body.startsOn!!, body.endsOn!!, body.coverMembershipId?.let { idOf(it) })

    fun toDto(firm: Firm): FirmDto =
        FirmDto(firm.id.toString(), firm.name, firm.defaultLanguage, firm.timezone, firm.mailDomain, firm.version)

    fun toDto(firms: List<MyFirm>): MyFirmsDto =
        MyFirmsDto(firms.map { MyFirmDto(it.firmId.toString(), it.name, it.roles.sorted(), it.status.code, it.active) })

    fun toDto(invitation: ContactInvitation): ContactInviteDto =
        ContactInviteDto(invitation.id.toString(), invitation.portalAccessId.toString(), invitation.expiresAt)

    fun joined(invitation: ContactInvitation): ContactJoinedDto =
        ContactJoinedDto(invitation.firmId.toString(), invitation.portalAccessId.toString())

    fun members(
        members: List<Membership>,
        caller: FirmCaller,
    ): RecordPage<MemberData> = RecordPage(members.map { member(it, caller) }, null)

    fun member(
        member: Membership,
        caller: FirmCaller,
    ): RecordEnvelope<MemberData> {
        val data =
            MemberData(
                member.userId.toString(),
                member.roles.sorted(),
                member.team,
                member.joinedAt,
                member.deactivatedAt,
                member.handoverTo?.toString(),
            )
        val status = statusDto(MemberKind, MemberKind.statusOf(member))
        return RecordEnvelope(
            id = member.id.toString(),
            type = "member",
            version = member.version,
            firmId = member.firmId.toString(),
            data = data,
            status = status,
            actions = memberActions(member, caller),
            lock = null,
            createdAt = member.joinedAt,
            updatedAt = member.deactivatedAt ?: member.joinedAt,
        )
    }

    fun invites(
        invitations: List<FirmInvitation>,
        now: Instant,
    ): RecordPage<InviteData> = RecordPage(invitations.map { invite(it, now) }, null)

    /** Only callers holding `firm.members.manage` see invitations, so an open one can always be cancelled. */
    fun invite(
        invitation: FirmInvitation,
        now: Instant,
    ): RecordEnvelope<InviteData> {
        val data =
            InviteData(
                invitation.roles.sorted(),
                invitation.expiresAt,
                invitation.createdBy.toString(),
                invitation.acceptedBy?.toString(),
                invitation.acceptedAt,
            )
        val status = InviteKind.statusOf(invitation, now)
        val cancellable = InviteKind.machine.targetOf(status, InviteKind.CANCEL) != null
        return RecordEnvelope(
            id = invitation.id.toString(),
            type = "invite",
            version = invitation.version,
            firmId = invitation.firmId.toString(),
            data = data,
            status = statusDto(InviteKind, status),
            actions = if (cancellable) listOf(RecordActionDto(InviteKind.CANCEL, "delete")) else emptyList(),
            lock = null,
            createdAt = invitation.createdAt,
            updatedAt = invitation.acceptedAt ?: invitation.createdAt,
        )
    }

    fun absences(views: List<AbsenceView>): RecordPage<AbsenceData> = RecordPage(views.map { absence(it) }, null)

    fun absence(view: AbsenceView): RecordEnvelope<AbsenceData> {
        val absence = view.absence
        val data =
            AbsenceData(absence.membershipId.toString(), absence.startsOn, absence.endsOn, absence.coverMembershipId?.toString())
        return RecordEnvelope(
            id = absence.id.toString(),
            type = "absence",
            version = absence.version,
            firmId = absence.firmId.toString(),
            data = data,
            status = statusDto(AbsenceKind, AbsenceKind.SET),
            actions = if (view.mayRemove) listOf(RecordActionDto("delete", "delete")) else emptyList(),
            lock = null,
            createdAt = absence.createdAt,
            updatedAt = absence.createdAt,
        )
    }

    private fun memberActions(
        member: Membership,
        caller: FirmCaller,
    ): List<RecordActionDto> {
        if (!FirmRoleRules.holds(caller.roles, Permission.FIRM_MEMBERS_MANAGE)) return emptyList()
        val moves =
            MemberKind.machine
                .actions(MemberKind.statusOf(member), FirmMover(caller)) { key -> holds(caller, key) }
                .map { RecordActionDto(it.key, "transition", to = it.to, input = it.input.ifEmpty { null }) }
        return listOf(RecordActionDto("edit", "edit")) + moves
    }

    private fun holds(
        caller: FirmCaller,
        permission: String,
    ): Boolean = Permission.fromKey(permission)?.let { FirmRoleRules.holds(caller.roles, it) } ?: false

    private fun statusDto(
        kind: FirmRecordKind,
        key: String,
    ): RecordStatusDto = kind.status(key).let { RecordStatusDto(it.key, it.tone.key) }

    private fun idOf(value: String): UUID = runCatching { UUID.fromString(value) }.getOrDefault(NIL)

    private companion object {
        const val DEFAULT_LANGUAGE = "bg"
        const val DEFAULT_ZONE = "Europe/Sofia"
        val NIL = UUID(0, 0)
    }
}
