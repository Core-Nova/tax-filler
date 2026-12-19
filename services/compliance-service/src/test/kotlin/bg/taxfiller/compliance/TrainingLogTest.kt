package bg.taxfiller.compliance

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** The staff training log: log, retry, list and filters, permissions, other firms, delete by a partner, history, RLS. */
class TrainingLogTest : ComplianceTestBase() {
    private fun entry(
        memberId: String,
        // test-quality: allow-clock the service checks these dates against the real day
        trainedOn: LocalDate = LocalDate.now().minusDays(3),
        topic: String = "Yearly AML refresher",
    ): Map<String, Any> = mapOf("memberId" to memberId, "trainedOn" to trainedOn.toString(), "topic" to topic, "hours" to "2.0")

    private fun historyKinds(
        firm: String,
        id: String,
    ): List<String> =
        inFirm(firm) {
            jdbc
                .sql(
                    "select kind from record_activity where record_type = 'training_entry' and record_id = cast(? as uuid) order by at, id",
                ).param(id)
                .query(String::class.java)
                .list()
        }

    @Test
    fun `an accountant logs a training, a retry makes nothing new, and the log filters by member and year`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val other = someone()
        val key = someone()
        val created = create("training-log", accountant, entry(accountant.sub), key)
        created.status shouldBe 201
        created.body!!["memberId"].asText() shouldBe accountant.sub
        created.body!!["hours"].asText() shouldBe "2.0"
        created.body!!["topic"].asText() shouldBe "Yearly AML refresher"
        created.body!!.has("createdAt") shouldBe true
        create("training-log", accountant, entry(accountant.sub), key).id shouldBe created.id
        create("training-log", accountant, entry(other, topic = "Other"), key).code shouldBe "idempotency_key_reused"
        create("training-log", accountant, entry(other, LocalDate.of(2024, 5, 2))).status shouldBe 201

        get("training-log", accountant).body!!["items"].size() shouldBe 2
        get("training-log?member=${accountant.sub}", accountant).body!!["items"].map { it["id"].asText() } shouldContainExactly
            listOf(created.id)
        get("training-log?year=2024", accountant).body!!["items"].map { it["memberId"].asText() } shouldContainExactly listOf(other)
        val first = get("training-log?limit=1", accountant).body!!
        first["items"].size() shouldBe 1
        val second = get("training-log?limit=1&cursor=${first["nextCursor"].asText()}", accountant).body!!
        second["items"].size() shouldBe 1
        second["nextCursor"].isNull shouldBe true
        historyKinds(firm, created.id) shouldContainExactly listOf("created")
    }

    @Test
    fun `a bad entry or query is refused`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        // test-quality: allow-clock the service checks these dates against the real day
        val tomorrow = create("training-log", accountant, entry(accountant.sub, LocalDate.now().plusDays(2)))
        tomorrow.status shouldBe 400
        tomorrow.body!!["errors"][0]["field"].asText() shouldBe "trainedOn"
        create("training-log", accountant, entry(accountant.sub) + ("hours" to "2.3")).status shouldBe 400
        create("training-log", accountant, mapOf("memberId" to accountant.sub)).status shouldBe 400
        post("training-log", accountant, entry(accountant.sub)).status shouldBe 400
        get("training-log?limit=0", accountant).status shouldBe 400
        get("training-log?year=1999", accountant).status shouldBe 400
        get("training-log?cursor=nope", accountant).status shouldBe 400
        get("training-log?member=nope", accountant).status shouldBe 400
    }

    @Test
    fun `reception has no access, another firm sees nothing, and only a partner deletes`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val reception = member(firm, "reception")
        create("training-log", reception, entry(reception.sub)).code shouldBe "permission_missing"
        get("training-log", reception).code shouldBe "permission_missing"
        val logged = create("training-log", accountant, entry(accountant.sub))

        val stranger = partner(newFirm())
        get("training-log", stranger).body!!["items"].size() shouldBe 0
        delete("training-log/${logged.id}", stranger, null).status shouldBe 404
        delete("training-log/${logged.id}", accountant, null).code shouldBe "partner_only"

        delete("training-log/${logged.id}", partner(firm), null).status shouldBe 204
        delete("training-log/${logged.id}", partner(firm), null).status shouldBe 404
        get("training-log", accountant).body!!["items"].size() shouldBe 0
        historyKinds(firm, logged.id) shouldContainExactly listOf("created", "deleted")
    }

    @Test
    fun `row-level security shows the training log of the bound firm only`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        create("training-log", accountant, entry(accountant.sub)).status shouldBe 201
        val count = { bound: String? -> inFirm(bound) { jdbc.sql("select count(*) from training_entry").query(Int::class.java).single() } }
        count(firm) shouldBe 1
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
