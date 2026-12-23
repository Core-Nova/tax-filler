package bg.taxfiller.practice.service

import bg.taxfiller.practice.model.Authorities
import bg.taxfiller.practice.model.Caller
import bg.taxfiller.practice.model.Filer
import bg.taxfiller.practice.model.FilingAuthority
import bg.taxfiller.practice.model.FirmPower
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.web.NotFoundException
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * "Who may file for this entity at this authority today" (AF33): a derived view, never stored. A power of attorney
 * counts when it is of the entity, registered (`active`, or `renewing` until it runs out), not past its expiry, covers
 * the authority (`scope`) and lists the `filing` capability. A power held by a member counts for that member while they
 * are an active member of the firm; the firm's own power counts for the members assigned to the client group (lead,
 * backup, team) who are active. The member's firm role is not known here: whoever consults the view (work-service, the
 * filing step) still checks the caller's own `filing.submit`-type permission from the token.
 */
class FilingAuthorityService(
    private val store: RecordStore,
    private val transactions: FirmTransactions,
    private val projection: AccessProjection,
    private val clock: Clock,
) {
    fun of(
        caller: Caller,
        entityId: UUID,
        authority: String,
    ): FilingAuthority = forFirm(caller.firmId, entityId, authority)

    /**
     * The same view for a firm named by a service (work-service's filing check, scope `filers:read`): there is no member
     * token, the firm comes from the request and the caller has checked its own member's access to the job.
     */
    fun forFirm(
        firmId: UUID,
        entityId: UUID,
        authority: String,
    ): FilingAuthority {
        if (authority !in Authorities.ALL) throw ValidationFailedException("authority", "unknown")
        val today = LocalDate.now(clock.withZone(SOFIA))
        return transactions.inFirm(firmId) {
            val entity = store.reader.find(RecordTables.ENTITY, firmId, entityId)?.let(store.rows::toModel) ?: throw NotFoundException()
            view(firmId, entity, authority, today)
        }
    }

    private fun view(
        firmId: UUID,
        entity: StoredRecord,
        authority: String,
        today: LocalDate,
    ): FilingAuthority {
        val valid = validPowers(firmId, entity, authority, today)
        val members = valid.filter { it.data.path(HOLDER_KIND).asText() == Authorities.HOLDER_MEMBER }
        val firmPowers = valid.filter { it.data.path(HOLDER_KIND).asText(Authorities.HOLDER_FIRM) == Authorities.HOLDER_FIRM }
        val direct = members.mapNotNull { filer(firmId, it, "member_poa", it.data.path(HOLDER_ID).asText("")) }
        val firm = firmPowers.firstOrNull()
        val assigned = if (firm == null) emptyList() else assignedFilers(firmId, entity.clientId, firm)
        return FilingAuthority(
            entity.id,
            authority,
            today,
            (direct + assigned).distinctBy { it.memberId },
            firm?.let { FirmPower(it.id, until(it)) },
        )
    }

    private fun validPowers(
        firm: UUID,
        entity: StoredRecord,
        authority: String,
        today: LocalDate,
    ): List<StoredRecord> =
        store.reader
            .byClients(RecordTables.POA, firm, listOf(entity.clientId))
            .map(store.rows::toModel)
            .filter { it.data.path(ENTITY_ID).asText("") == entity.id.toString() }
            .filter { it.status == PoaKind.ACTIVE || it.status == PoaKind.RENEWING }
            .filter { until(it)?.isBefore(today) != true }
            .filter { authority in Authorities.of(it.data.path(SCOPE).asText(null)) }
            .filter { it.data.path(CAPABILITIES).any { c -> c.asText() == Authorities.FILING } }

    private fun assignedFilers(
        firm: UUID,
        clientId: UUID,
        power: StoredRecord,
    ): List<Filer> {
        val assignment =
            store.reader
                .byClients(RecordTables.ASSIGNMENT, firm, listOf(clientId))
                .firstOrNull()
                ?.let(store.rows::toModel)
                ?: return emptyList()
        val ids =
            listOf(assignment.data.path("leadId"), assignment.data.path("backupId")).map { it.asText("") } +
                assignment.data.path("teamIds").map { it.asText() }
        return ids.filter { it.isNotBlank() }.distinct().mapNotNull { filer(firm, power, "firm_poa", it) }
    }

    private fun filer(
        firm: UUID,
        power: StoredRecord,
        via: String,
        member: String,
    ): Filer? = if (member.isBlank() || !projection.isActiveMember(firm, member)) null else Filer(member, via, power.id, until(power))

    private fun until(power: StoredRecord): LocalDate? = dateIn(power.data, PoaKind.EXPIRES_ON)

    private companion object {
        const val HOLDER_KIND = "holderKind"
        const val HOLDER_ID = "holderId"
        const val ENTITY_ID = "entityId"
        const val SCOPE = "scope"
        const val CAPABILITIES = "capabilities"
        val SOFIA: ZoneId = ZoneId.of("Europe/Sofia")
    }
}
