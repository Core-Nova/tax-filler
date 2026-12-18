package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainAll
import io.kotest.matchers.collections.shouldNotBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * AF04: the firm owns the client, so every audit entry names the firm as well as the member: the decision records
 * (`audit.decision.v1`, `subject` and `firmId`), a refusal of a record that does not exist included, and the history
 * lines (`record_activity`, `actor_id` in the firm's rows).
 */
class FirmAuditTest : PracticeTestBase() {
    private fun decisionsOf(member: Member) =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'audit.decision.v1' and payload ->> 'subject' = ? " +
                    "order by created_at, id",
            ).params(member.sub)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `every decision on a member's request names the firm, a missing or hidden record too`() {
        val firm = newFirm()
        val partner = partner(firm)
        val member = accountant(firm)
        val open = newClient(partner)
        val hidden = newClient(partner)
        create("assignments", partner, mapOf("clientId" to hidden.id, "leadId" to partner.sub, "restricted" to true)).status shouldBe 201

        get("clients/${open.id}", member).status shouldBe 200
        get("clients/${hidden.id}", member).status shouldBe 404
        get("clients/${UUID.randomUUID()}", member).status shouldBe 404

        val decisions = decisionsOf(member)
        decisions.shouldNotBeEmpty()
        decisions.map { it["firmId"]?.asText() }.toSet() shouldBe setOf(firm)
        decisions.map { it["result"].asText() }.toSet() shouldContainAll setOf("allow", "deny")
    }

    @Test
    fun `history lines of a firm record name the member who acted, in the firm's rows`() {
        val firm = newFirm()
        val partner = partner(firm)
        val client = newClient(partner)
        val actors =
            tx.execute {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .params(firm)
                    .query(String::class.java)
                    .single()
                jdbc
                    .sql("select firm_id::text || ' ' || actor_id from record_activity where record_id = ?::uuid")
                    .params(client.id)
                    .query(String::class.java)
                    .list()
            }!!
        actors.shouldNotBeEmpty()
        actors.toSet() shouldBe setOf("$firm ${partner.sub}")
    }
}
