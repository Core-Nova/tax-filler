package bg.taxfiller.identity

import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.PortalAccessChanged
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

/** V48 (ADR 0007): a partner asks for the deletion of the firm or of a client group, and what has to happen before it starts. */
class FirmErasureTest : FirmErasureTestBase() {
    @Test
    fun `another partner confirms, every service answers, the time passes, and only then everything goes`() {
        val (first, second, firm) = firmOfTwo()
        val id = asked(partner(first.id, firm))
        outbox(FirmErasureEvents.REQUESTED, firm).shouldBeEmpty()
        confirm(partner(first.id, firm), id).refused(409, "second_partner_required")
        confirm(partner(second, firm), id).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("waiting") }
        }
        outbox(FirmErasureEvents.REQUESTED, firm) shouldHaveSize 1

        // everybody clear at once: the waiting time still has to pass
        expected.others.forEach { answer(id, it) }
        progress.tick()
        staff(id)["status"].asText() shouldBe "waiting"

        waitAndAnswer(id, Duration.ofDays(30))
        progress.tick()
        staff(id)["status"].asText() shouldBe "started"
        outbox(FirmErasureEvents.FIRM_DELETED, firm).single()["requestId"].asText() shouldBe id
        outbox(FirmEvents.MEMBER_DEACTIVATED, firm) shouldHaveSize 2
        cancel(partner(first.id, firm), id).andExpect { status { is4xxClientError() } }

        ownPart(id)
        stateOf(id, "identity-service") shouldBe "confirmed"
        count("membership", firm) shouldBe 0
        jdbc
            .sql("select name from firm where id = ?::uuid")
            .param(firm)
            .query(String::class.java)
            .single() shouldBe "deleted"
        count("legal_acceptance", firm) shouldBe 2

        expected.others.dropLast(1).forEach { complete(id, it) }
        stateOf(id, expected.others.last()) shouldBe "missing"
        staff(id)["status"].asText() shouldBe "started"
        complete(id, expected.others.last())
        staff(id)["status"].asText() shouldBe "completed"
    }

    @Test
    fun `a silent service, a reason or an old answer keeps it from starting`() {
        val (first, second, firm) = firmOfTwo()
        val id = asked(partner(first.id, firm))
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        val silent = expected.others.last()
        clock.advance(Duration.ofDays(31))
        progress.tick()
        expected.others.filter { it != silent }.forEach { answer(id, it) }
        progress.tick()
        staff(id)["status"].asText() shouldBe "waiting"
        stateOf(id, silent) shouldBe "missing"

        answer(id, silent, "legal_hold")
        progress.tick()
        stateOf(id, silent) shouldBe "blocked"
        staff(id)["status"].asText() shouldBe "waiting"

        // the next day's question makes every earlier answer old, also when it comes late
        clock.advance(Duration.ofDays(1))
        progress.tick()
        answer(id, silent, round = staffRound(id) - 1)
        expected.others.filter { it != silent }.forEach { answer(id, it) }
        progress.tick()
        staff(id)["status"].asText() shouldBe "waiting"
        answer(id, silent)
        progress.tick()
        staff(id)["status"].asText() shouldBe "started"
    }

    @Test
    fun `any partner cancels until it starts, and nothing happens afterwards`() {
        val (first, second, firm) = firmOfTwo()
        val id = asked(partner(first.id, firm))
        ask(partner(second, firm)).refused(409, "erasure_pending")
        ask(partner(second, firm), client).refused(409, "erasure_pending")
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        cancel(partner(first.id, firm, recent = false), id).andExpect {
            status { isOk() }
            jsonPath("$.status") { value("cancelled") }
        }
        clock.advance(Duration.ofDays(40))
        progress.tick()
        expected.others.forEach { answer(id, it, round = 1) }
        progress.tick()
        outbox(FirmErasureEvents.FIRM_DELETED, firm).shouldBeEmpty()
        count("membership", firm) shouldBe 2
        cancel(partner(first.id, firm), id).refused(409, "erasure_state")
        ask(partner(second, firm)).andExpect { status { isCreated() } }
    }

    @Test
    fun `the clients the workspace still holds are named to the services, one who claimed the record is not`() {
        val (first, second, firm) = firmOfTwo()
        val (held, claimed) = UUID.randomUUID() to UUID.randomUUID()
        listOf(held, claimed).forEach { managed(firm, first.id, it) }
        jdbc
            .sql("update taxpayer set kind = 'self', workspace_id = null, owner_user_id = id where id = ?")
            .param(claimedAccount(claimed))
            .update()
        val id = asked(partner(first.id, firm))
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        waitAndAnswer(id, Duration.ofDays(30))
        progress.tick()
        ownPart(id)
        clock.advance(Duration.ofDays(1).plusMinutes(1))
        progress.tick()
        // the second announcement names them too, although identity's own rows are gone by then
        outbox(FirmErasureEvents.FIRM_DELETED, firm).map { e -> e["taxpayerIds"].map { it.asText() } } shouldBe
            listOf(listOf(held.toString()), listOf(held.toString()))
        jdbc
            .sql("select count(*) from taxpayer where id in (?, ?)")
            .params(held, claimed)
            .query(Int::class.java)
            .single() shouldBe 1
    }

    private fun managed(
        firm: String,
        by: UUID,
        id: UUID,
    ) {
        jdbc.sql("insert into taxpayer (id, kind, workspace_id) values (?, 'managed', ?::uuid)").params(id, firm).update()
        jdbc
            .sql(
                "insert into managed_client (taxpayer_id, workspace_id, display_name_cipher, created_by) values (?, ?::uuid, 'sealed', ?)",
            ).params(id, firm, by)
            .update()
    }

    /** The account a claim makes: it has the taxpayer's own id. */
    private fun claimedAccount(id: UUID): UUID {
        jdbc
            .sql("insert into app_user (id, email, password_hash, status) values (?, ?, '!', 'active')")
            .params(id, newEmail())
            .update()
        return id
    }

    @Test
    fun `the deletion of a client group leaves the firm at work and takes its portal contacts, late news included`() {
        val (first, second, firm) = firmOfTwo()
        val (contact, _) = createUser()
        val (gone, stays) = UUID.randomUUID() to UUID.randomUUID()
        access(firm, gone, client, contact)
        access(firm, stays, UUID.randomUUID(), contact)
        val id = asked(partner(first.id, firm), client)
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        waitAndAnswer(id, Duration.ofDays(7))
        progress.tick()
        outbox(FirmErasureEvents.CLIENT_DELETED, firm).single()["clientId"].asText() shouldBe client.toString()
        ownPart(id)

        accesses(firm) shouldBe listOf(stays)
        count("membership", firm) shouldBe 2
        runCatching { access(firm, gone, client, contact) }.isFailure shouldBe true
        accesses(firm) shouldBe listOf(stays)
    }

    private fun access(
        firm: String,
        accessId: UUID,
        clientId: UUID,
        account: UUID,
    ) {
        val payload =
            PortalAccessChanged(
                eventId = UUID.randomUUID(),
                occurredAt = clock.instant(),
                firmId = UUID.fromString(firm),
                actorId = null,
                portalAccessId = accessId,
                clientId = clientId,
                contactId = UUID.randomUUID(),
                accountId = account.toString(),
                active = true,
                rights = emptyList(),
                entityIds = emptyList(),
                status = "active",
            )
        portal.onEvent(Event("practice.portal.access_changed.v1", json.writeValueAsBytes(payload), someId(), 1))
    }

    private fun accesses(firm: String): List<UUID> =
        jdbc
            .sql("select portal_access_id from portal_contact where firm_id = ?::uuid")
            .param(firm)
            .query(UUID::class.java)
            .list()

    @Test
    fun `a started deletion is announced again until everyone confirmed, and messages that do not fit are ignored`() {
        val (first, second, firm) = firmOfTwo()
        val id = asked(partner(first.id, firm))
        complete(id, "work-service")
        stateOf(id, "work-service") shouldBe "missing"
        confirm(partner(second, firm), id).andExpect { status { isOk() } }
        answer(id, "some-other-service", "legal_hold")
        waitAndAnswer(id, Duration.ofDays(30))
        progress.tick()
        progress.tick()
        outbox(FirmErasureEvents.FIRM_DELETED, firm) shouldHaveSize 1
        clock.advance(Duration.ofDays(1).plusMinutes(1))
        progress.tick()
        outbox(FirmErasureEvents.FIRM_DELETED, firm) shouldHaveSize 2
        // a service that refuses after the start is seen as blocked, never as confirmed
        answer(id, "work-service", "legal_hold")
        stateOf(id, "work-service") shouldBe "blocked"
        staff(id)["services"].map { it["service"].asText() } shouldContainExactlyInAnyOrder expected.all
    }
}
