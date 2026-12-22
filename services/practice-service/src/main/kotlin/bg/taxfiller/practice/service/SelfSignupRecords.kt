package bg.taxfiller.practice.service

import bg.taxfiller.messaging.RecipientAudience
import bg.taxfiller.practice.event.PracticeEventRecorder
import bg.taxfiller.practice.event.SearchDocFacts
import bg.taxfiller.practice.event.SelfSignedUpFacts
import bg.taxfiller.practice.model.Actor
import bg.taxfiller.practice.model.ClientGroupKind
import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.LeadKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.PublicPage
import bg.taxfiller.practice.model.RecordDataShape
import bg.taxfiller.practice.model.RecordKind
import bg.taxfiller.practice.model.SelfSignupDetails
import bg.taxfiller.practice.model.StoredRecord
import bg.taxfiller.practice.repository.ContactConsents
import bg.taxfiller.practice.repository.MemberDirectory
import bg.taxfiller.practice.repository.SelfSignupRow
import bg.taxfiller.records.AccessProjection
import bg.taxfiller.records.HistoryKind
import bg.taxfiller.records.HistoryLine
import bg.taxfiller.records.RecordRef
import bg.taxfiller.security.authz.FirmRoleBundles
import bg.taxfiller.security.authz.Permission
import com.fasterxml.jackson.databind.node.JsonNodeFactory
import com.fasterxml.jackson.databind.node.ObjectNode
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Who hears of a sign-up and where its consent goes: the member projection, the role directory and the consent register. */
data class SelfSignupPeople(
    val projection: AccessProjection,
    val members: MemberDirectory,
    val consents: ContactConsents,
    /** The version of the firm-news consent text when identity does not name one. */
    val newsTextVersion: String,
)

/**
 * Makes what a public-page sign-up (AF56) becomes, in the consumer's firm transaction, as the system: a prospect client
 * group of kind person, its person entity, the contact (name and address from identity), a `new` lead with source
 * `self_signup`, the page's owner and `origin {public_page, pageVersion}`, and an active portal access for the person's
 * account with the rights sign, pay, upload and approve (`origin self_signup`). Each record gets a history line by
 * `system`; client group, entity and contact go to the search feed as any other. Then `practice.portal.access_changed.v1`
 * (through [PortalAccessAnnouncer], with the origin), `practice.client.self_signed_up.v1` and `notify.requested`
 * `practice.lead.self_signup` to the lead owner, else the page's members to tell, else every active member with
 * `firm.manage`. Events and notices carry ids only.
 */
class SelfSignupRecords(
    private val store: RecordStore,
    private val shape: RecordDataShape,
    private val events: PracticeEventRecorder,
    private val announcer: PortalAccessAnnouncer,
    private val people: SelfSignupPeople,
    private val clock: Clock,
) {
    fun create(
        page: PublicPage,
        details: SelfSignupDetails,
    ): SelfSignupRow {
        val firm = details.firmId
        val now = clock.instant()
        val at = Stamp(firm, now)
        val name = nameOf(details)
        val client = insert(ClientGroupKind, at, null, ClientGroupKind.PROSPECT, clientData(name, now))
        val entity = insert(EntityKind, at, client.id, EntityKind.initialStatus, entityData(client.id, name))
        val contact = insert(ContactKind, at, client.id, ContactKind.initialStatus, contactData(client.id, entity.id, name, details))
        listOf(client to CLIENT_DOC, entity to ENTITY_DOC, contact to PERSON_DOC).forEach { (record, type) ->
            events.searchDocUpserted(firm, null, SearchDocFacts(type, record.id, record.clientId, record.status, name))
        }
        val owner = page.leadOwnerId?.takeIf { people.projection.isActiveMember(firm, it.toString()) }
        val lead = insert(LeadKind, at, null, LeadKind.NEW, leadData(name, details, owner, client.id, page.version))
        val access =
            insert(PortalAccessKind, at, client.id, PortalAccessKind.ACTIVE, accessData(client.id, contact.id, details.userId))
        // the system acted: no member in the event (`actorId` null), `system` in the history line
        announcer.changed(access, null)
        if (details.newsConsent == true) {
            people.consents.decide(firm, contact.id, GIVEN, details.newsConsentVersion ?: people.newsTextVersion, now)
        }
        events.clientSelfSignedUp(firm, SelfSignedUpFacts(client.id, lead.id, access.id))
        val recipients = recipients(firm, owner, page)
        if (recipients.isNotEmpty()) {
            val refs = mapOf(LEAD_ID to lead.id.toString(), CLIENT_ID to client.id.toString())
            events.notifyRequested(firm, NOTICE_KEY, recipients, refs, RecipientAudience.MEMBER)
        }
        return SelfSignupRow(
            UUID.randomUUID(),
            firm,
            details.signupId,
            details.userId,
            client.id,
            lead.id,
            contact.id,
            access.id,
            SelfSignupRow.JOINED,
            now,
        )
    }

    /**
     * The lead's owner; else the page's members to tell who are active; else every member with `firm.manage` not
     * deactivated; else the member who last saved the page.
     */
    private fun recipients(
        firm: UUID,
        owner: UUID?,
        page: PublicPage,
    ): List<String> {
        if (owner != null) return listOf(owner.toString())
        val named = page.notifyMemberIds.map { it.toString() }.filter { people.projection.isActiveMember(firm, it) }
        if (named.isNotEmpty()) return named
        val managers = people.members.activeWithRoles(firm, MANAGERS)
        if (managers.isNotEmpty()) return managers
        // the member who last saved the page held firm.manage then (PUT needs it); unless they were deactivated since
        return listOfNotNull(page.updatedBy?.takeIf { !people.members.isDeactivated(firm, it) })
    }

    /** The firm and the time every record of one sign-up is made with. */
    private class Stamp(
        val firm: UUID,
        val now: Instant,
    )

    private fun insert(
        kind: RecordKind,
        at: Stamp,
        clientId: UUID?,
        status: String,
        data: ObjectNode,
    ): StoredRecord {
        val id = UUID.randomUUID()
        val record = StoredRecord(id, at.firm, clientId ?: id, 1, status, shape.normalise(kind.type, data), at.now, at.now)
        store.writer.insert(kind.table, store.rows.toRow(record))
        store.activity.add(RecordRef(at.firm, kind.type, id), HistoryLine(at.now, Actor.SYSTEM_ID, HistoryKind.CREATED))
        return record
    }

    private fun clientData(
        name: String,
        now: Instant,
    ): ObjectNode =
        node()
            .put(NAME, name)
            .put(KIND, PERSON)
            .put(SINCE, now.atOffset(ZoneOffset.UTC).year)
            .put(REFERRAL_SOURCE, SELF_SIGNUP)

    private fun entityData(
        clientId: UUID,
        name: String,
    ): ObjectNode =
        node()
            .put(CLIENT_ID, clientId.toString())
            .put(NAME, name)
            .put(ENTITY_KIND, PERSON)

    private fun contactData(
        clientId: UUID,
        entityId: UUID,
        name: String,
        details: SelfSignupDetails,
    ): ObjectNode {
        val data = node().put(CLIENT_ID, clientId.toString()).put(NAME, name).put(EMAIL, details.email)
        data
            .putArray(ROLES)
            .addObject()
            .put(ENTITY_ID, entityId.toString())
            .put(ROLE, OWNER)
        return data
    }

    private fun leadData(
        name: String,
        details: SelfSignupDetails,
        owner: UUID?,
        clientId: UUID,
        pageVersion: Int,
    ): ObjectNode {
        val data =
            node()
                .put(NAME, name)
                .put(KIND, PERSON)
                .put(EMAIL, details.email)
                .put(REFERRAL_SOURCE, SELF_SIGNUP)
                .put(CLIENT_ID, clientId.toString())
        owner?.let { data.put(OWNER_ID, it.toString()) }
        data.putObject(LeadKind.ORIGIN).put(KIND, PUBLIC_PAGE).put(PAGE_VERSION, pageVersion)
        return data
    }

    private fun accessData(
        clientId: UUID,
        contactId: UUID,
        accountId: UUID,
    ): ObjectNode {
        val data =
            node()
                .put(CLIENT_ID, clientId.toString())
                .put(PortalAccessKind.CONTACT_ID, contactId.toString())
                .put(PortalAccessKind.ACCOUNT_ID, accountId.toString())
                .put(PortalAccessKind.ORIGIN, PracticeEventRecorder.ORIGIN_SELF_SIGNUP)
        val rights = data.putArray(RIGHTS)
        RIGHTS_GIVEN.forEach { rights.add(it) }
        return data
    }

    private fun node(): ObjectNode = JsonNodeFactory.instance.objectNode()

    private fun nameOf(details: SelfSignupDetails): String {
        val typed = details.displayName?.trim().orEmpty()
        return typed.ifEmpty { details.email.substringBefore('@') }.take(MAX_NAME)
    }

    companion object {
        /** The notice to the firm (catalogue key in notification-service, audience member). */
        const val NOTICE_KEY = "practice.lead.self_signup"
        const val SELF_SIGNUP = "self_signup"
        val RIGHTS_GIVEN = listOf("approve", "pay", "sign", "upload")
        private val MANAGERS =
            FirmRoleBundles.BY_ROLE
                .filterValues { Permission.FIRM_MANAGE in it.permissions }
                .keys
                .map { it.key }
                .toSet()
        private const val MAX_NAME = 120
        private const val NAME = "name"
        private const val KIND = "kind"
        private const val SINCE = "since"
        private const val PERSON = "person"
        private const val EMAIL = "email"
        private const val ROLES = "roles"
        private const val ROLE = "role"
        private const val OWNER = "owner"
        private const val RIGHTS = "rights"
        private const val CLIENT_ID = "clientId"
        private const val ENTITY_ID = "entityId"
        private const val ENTITY_KIND = "entityKind"
        private const val LEAD_ID = "leadId"
        private const val OWNER_ID = "ownerId"
        private const val REFERRAL_SOURCE = "referralSource"
        private const val PUBLIC_PAGE = "public_page"
        private const val PAGE_VERSION = "pageVersion"
        private const val GIVEN = "given"
        private const val CLIENT_DOC = "client"
        private const val ENTITY_DOC = "entity"
        private const val PERSON_DOC = "person"
    }
}
