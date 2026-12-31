package bg.taxfiller.identity.contract

import bg.taxfiller.identity.event.ConsentEvents
import bg.taxfiller.identity.event.OutboxConsentEventRecorder
import bg.taxfiller.identity.event.OutboxFirmErasureEventRecorder
import bg.taxfiller.identity.event.OutboxFirmEventRecorder
import bg.taxfiller.identity.event.OutboxGrantEventRecorder
import bg.taxfiller.identity.event.OutboxTaxpayerEventRecorder
import bg.taxfiller.identity.event.OutboxUserEventRecorder
import bg.taxfiller.identity.event.TaxpayerEvents
import bg.taxfiller.identity.model.Absence
import bg.taxfiller.identity.model.ContactInvitation
import bg.taxfiller.identity.model.DataHandover
import bg.taxfiller.identity.model.DelegationGrant
import bg.taxfiller.identity.model.DeletionStep
import bg.taxfiller.identity.model.FirmErasure
import bg.taxfiller.identity.model.FirmErasureState
import bg.taxfiller.identity.model.GrantStatus
import bg.taxfiller.identity.model.GrantTerms
import bg.taxfiller.identity.model.GranteeKind
import bg.taxfiller.identity.model.InvitationStatus
import bg.taxfiller.identity.model.Membership
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.GrantEndReason
import bg.taxfiller.messaging.GranteeKinds
import bg.taxfiller.messaging.KeptRecords
import bg.taxfiller.messaging.LoginFailureReason
import bg.taxfiller.messaging.NotifyContract
import bg.taxfiller.messaging.OutboxMessage
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

/** TP05: every event identity-service records in its outbox, built by its own recorders, satisfies contracts/asyncapi/events.yaml. */
class EventContractTest {
    /** The mapper as Spring Boot configures it for the service: dates as ISO strings, not numbers. */
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
            .build<com.fasterxml.jackson.databind.ObjectMapper>()
    private val now = Instant.parse("2027-01-10T08:00:00Z")
    private val clock = Clock.fixed(now, ZoneOffset.UTC)
    private val sent = mutableListOf<Pair<String, String>>()

    private val outbox =
        object : OutboxStore {
            override fun add(
                id: UUID,
                subject: String,
                payloadJson: String,
                createdAt: Instant,
            ) {
                sent += subject to payloadJson
            }

            override fun claimDue(
                now: Instant,
                limit: Int,
            ): List<OutboxMessage> = error("not used")

            override fun markPublished(
                id: UUID,
                at: Instant,
            ) = error("not used")

            override fun markFailed(
                id: UUID,
                attempts: Int,
                nextAttemptAt: Instant,
            ) = error("not used")

            override fun purgePublishedBefore(cutoff: Instant): Int = error("not used")
        }

    private fun assertAllValid(vararg expected: String) {
        sent.map { it.first }.distinct() shouldContainAll expected.toList()
        sent.forEach { (subject, payload) -> EventSchemaAssert.assertValid(subject, payload) }
    }

    private fun id() = UUID.randomUUID()

    @Test
    fun `the account events match the catalogue`() {
        val users = OutboxUserEventRecorder(outbox, json, clock)
        users.userRegistered(id())
        users.userRegistered(id(), "google")
        users.userVerified(id())
        listOf(LoginFailureReason.BAD_CREDENTIALS, LoginFailureReason.UNVERIFIED, LoginFailureReason.LOCKED, LoginFailureReason.MFA_FAILED)
            .forEach { users.loginFailed(id(), it) }
        users.loginFailed(null, LoginFailureReason.BAD_CREDENTIALS, "google")
        users.userDeleted(id(), now)
        assertAllValid("user.registered", "user.verified", "user.login_failed", "user.deleted")
    }

    @Test
    fun `the consent events match the catalogue`() {
        val consents = OutboxConsentEventRecorder(outbox, json)
        consents.decided(id(), "health_data", "1", "given", now)
        consents.decided(id(), "health_data", "1", "withdrawn", now)
        assertAllValid(ConsentEvents.DECIDED)
    }

    @Test
    fun `the grant events match the catalogue`() {
        val grants = OutboxGrantEventRecorder(outbox, json, clock)
        val terms = GrantTerms(setOf("case:read", "documents:read"), setOf(2026), setOf("BG"), now.plusSeconds(86_400))
        val grant = DelegationGrant(id(), id(), id(), terms, GrantStatus.ACTIVE, now, null, null)
        val firmGrant = grant.copy(id = id(), granteeKind = GranteeKind.FIRM, firmId = id())
        grants.created(grant)
        grants.created(firmGrant)
        grants.ended(grant, GrantEndReason.REVOKED, id())
        grants.ended(grant, GrantEndReason.EXPIRED, null)
        grants.ended(firmGrant, GrantEndReason.REVOKED, id())
        assertAllValid("identity.grant.created.v1", "identity.grant.revoked.v1")
        sent.map { json.readTree(it.second)["granteeKind"].asText() } shouldBe
            listOf("accountant", "firm", "accountant", "accountant", "firm")
        sent.forEach { (_, payload) -> json.readTree(payload).has("firmId") shouldBe false }
    }

    @Test
    fun `the grantee kinds of the model are the values the grant events carry`() {
        GranteeKind.entries.map { it.code }.toSet() shouldBe setOf(GranteeKinds.ACCOUNTANT, GranteeKinds.FIRM)
    }

    @Test
    fun `a grant event without the grantee kind, as written before it existed, still matches the catalogue`() {
        val created =
            """{"eventId":"${id()}","occurredAt":"2027-01-10T08:00:00Z","grantId":"${id()}","clientUserId":"${id()}",""" +
                """"accountantUserId":"${id()}","scopes":["case:read"],"taxYears":[2026],"countries":["BG"],""" +
                """"expiresAt":"2027-02-10T08:00:00Z"}"""
        EventSchemaAssert.problems("identity.grant.created.v1", created) shouldBe emptyList()
        val wrongKind = created.replace("}", ""","granteeKind":"workspace"}""")
        EventSchemaAssert.problems("identity.grant.created.v1", wrongKind).isNotEmpty() shouldBe true
    }

    @Test
    fun `the taxpayer events match the catalogue`() {
        val taxpayers = OutboxTaxpayerEventRecorder(outbox, json, clock)
        listOf(TaxpayerEvents.CREATED, TaxpayerEvents.ARCHIVED, TaxpayerEvents.UNARCHIVED, TaxpayerEvents.CLAIMED)
            .forEach { taxpayers.record(it, id(), id(), id()) }
        assertAllValid(TaxpayerEvents.CREATED, TaxpayerEvents.ARCHIVED, TaxpayerEvents.UNARCHIVED, TaxpayerEvents.CLAIMED)
    }

    @Test
    fun `the firm and member events match the catalogue`() {
        val firms = OutboxFirmEventRecorder(outbox, json, clock)
        val member = Membership.joining(id(), id(), setOf("partner", "preparer"), now)
        val actor = id()
        val absence = Absence(id(), member.firmId, member.id, LocalDate.of(2027, 2, 1), LocalDate.of(2027, 2, 9), id(), 1, actor, now)
        val invitation = ContactInvitation(id(), member.firmId, id(), "hash", InvitationStatus.OPEN, now.plusSeconds(60), actor, now)
        firms.firmCreated(member, actor)
        firms.memberJoined(member, actor)
        firms.memberChanged(member.copy(roles = setOf("partner")), actor)
        firms.memberDeactivated(member.copy(handoverTo = id()), actor)
        firms.memberDeactivated(member, actor)
        firms.absenceSet(absence, id(), id(), actor)
        firms.absenceSet(absence.copy(coverMembershipId = null), id(), null, actor)
        firms.absenceRemoved(absence, actor)
        firms.contactJoined(invitation, id())
        assertAllValid(
            "identity.firm.created.v1",
            "identity.member.joined.v1",
            "identity.member.changed.v1",
            "identity.member.deactivated.v1",
            "identity.member.absence_set.v1",
            "identity.member.absence_removed.v1",
            "identity.firm.contact_joined.v1",
        )
    }

    @Test
    fun `a payload that breaks the contract is refused`() {
        EventSchemaAssert.problems("user.registered", """{"eventId":"nope","userId":"x"}""").isNotEmpty() shouldBe true
        EventSchemaAssert.problems("user.nothing", "{}").single() shouldBe "user.nothing is not a channel of the catalogue"
    }

    @Test
    fun `the messages about the deletion of a firm or a client group match, the services' answers included`() {
        val firm =
            FirmErasure(
                id = UUID.randomUUID(),
                firmId = UUID.randomUUID(),
                clientId = null,
                state = FirmErasureState.STARTED,
                handover = DataHandover.RECEIVED,
                requestedBy = UUID.randomUUID(),
                requestedAt = now,
                confirmedAt = now,
                notBefore = now,
                round = 3,
                askedAt = now,
                startedAt = now,
                announcedAt = now,
                completedAt = null,
            )
        val client = UUID.randomUUID()
        val recorder = OutboxFirmErasureEventRecorder(outbox, json)
        recorder.partnersTold(DeletionStep.REQUESTED, firm.firmId, listOf(client), now)
        listOf(firm.copy(taxpayerIds = listOf(client)), firm.copy(clientId = client)).forEach {
            recorder.asked(it, now)
            recorder.deleted(it, now)
        }
        val answer = FirmErasureAnswered(UUID.randomUUID(), now, firm.firmId, firm.id, client, "work-service", 3, listOf("legal_hold"))
        sent += FirmErasureEvents.ANSWERED to json.writeValueAsString(answer)
        val kept = listOf(KeptRecords("access_log", 2, LocalDate.of(2033, 1, 1)), KeptRecords("contract_evidence", 1))
        val done = FirmErasureCompleted(UUID.randomUUID(), now, firm.firmId, firm.id, null, "audit-service", mapOf("job" to 2L), kept)
        sent += FirmErasureEvents.COMPLETED to json.writeValueAsString(done)

        sent.map { it.first }.toSet() shouldBe
            setOf(
                NotifyContract.REQUESTED,
                FirmErasureEvents.REQUESTED,
                FirmErasureEvents.FIRM_DELETED,
                FirmErasureEvents.CLIENT_DELETED,
                FirmErasureEvents.ANSWERED,
                FirmErasureEvents.COMPLETED,
            )
        sent.flatMap { (subject, payload) -> EventSchemaAssert.problems(subject, payload) } shouldBe emptyList()
    }
}
