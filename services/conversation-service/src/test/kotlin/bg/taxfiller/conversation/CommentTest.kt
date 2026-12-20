package bg.taxfiller.conversation

import bg.taxfiller.messaging.NotifyContract
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/** Team comments on records of any service: reading, writing, mentions and their notifications, edit, delete, isolation. */
class CommentTest : ConversationTestBase() {
    @Autowired lateinit var owners: FakeRecordOwners

    /** A job of work-service that every caller in the tests may read, for client group [clientId]. */
    private fun job(clientId: UUID? = null): String {
        val ref = "work:job:${UUID.randomUUID()}"
        owners.readable(ref, clientId)
        return ref
    }

    private fun comment(
        who: Member,
        record: String,
        body: String = "Example comment text",
        mentions: List<String> = emptyList(),
        key: String = someone(),
    ): Answer = create("comments", who, mapOf("record" to record, "body" to body, "mentions" to mentions), key)

    private fun notifications(commentId: String) =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = ? and payload -> 'refs' ->> 'commentId' = ? order by created_at, id",
            ).params(NotifyContract.REQUESTED, commentId)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `a comment with mentions is listed oldest first, and each mentioned member but the author is notified with ids only`() {
        val firm = newFirm()
        val author = accountant(firm)
        val colleague = member(firm, "assistant")
        joined(author)
        joined(colleague)
        val record = job()
        val key = someone()
        val first = comment(author, record, "Example note for a colleague", listOf(colleague.sub, author.sub), key)
        first.status shouldBe 201
        first.etag shouldBe "\"1\""
        first.body!!["record"].asText() shouldBe record
        first.body!!["authorId"].asText() shouldBe author.sub
        first.body!!["mentions"].map { it.asText() } shouldContainExactly listOf(colleague.sub, author.sub)
        comment(author, record, "Example note for a colleague", listOf(colleague.sub, author.sub), key).id shouldBe first.id
        val second = comment(colleague, record, "Example answer")
        val listed = get("comments?record=$record", author).body!!
        listed["items"].map { it["id"].asText() } shouldContainExactly listOf(first.id, second.id)
        listed["items"][0]["body"].asText() shouldBe "Example note for a colleague"
        val sent = notifications(first.id)
        sent.size shouldBe 1
        sent[0]["eventKey"].asText() shouldBe "conversation.mention"
        sent[0]["recipientAudience"].asText() shouldBe "member"
        sent[0]["recipientIds"].map { it.asText() } shouldContainExactly listOf(colleague.sub)
        sent[0]["refs"]["record"].asText() shouldBe record
        sent[0].toString() shouldNotContain "Example note"
        notifications(second.id).size shouldBe 0
        get("comments?record=$record&limit=1", author).body!!["nextCursor"].isTextual shouldBe true
        val stored =
            inFirm(firm) {
                jdbc
                    .sql("select payload from sealed_content where record_type = 'comment' and record_id = ?")
                    .param(UUID.fromString(first.id))
                    .query(String::class.java)
                    .single()
            }
        stored shouldNotContain "Example note"
    }

    @Test
    fun `only active members assigned to a restricted client may be mentioned`() {
        val firm = newFirm()
        val author = partner(firm)
        val active = accountant(firm)
        val unknown = accountant(firm)
        joined(active)
        comment(author, job(), mentions = listOf(unknown.sub)).code shouldBe "mention_not_allowed"
        val client = UUID.randomUUID()
        restrict(firm, client.toString(), author.sub)
        val refused = comment(author, job(client), mentions = listOf(active.sub))
        refused.code shouldBe "mention_not_allowed"
        refused.body!!["errors"][0]["field"].asText() shouldBe "mentions[0]"
        restrict(firm, client.toString(), author.sub, active.sub)
        comment(author, job(client), mentions = listOf(active.sub)).status shouldBe 201
    }

    @Test
    fun `a record the caller may not read has no comments for them`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        get("comments?record=work:job:${UUID.randomUUID()}", accountant).code shouldBe "not_found"
        comment(accountant, "work:job:${UUID.randomUUID()}").code shouldBe "not_found"
        get("comments?record=job-1", accountant).body!!["errors"][0]["field"].asText() shouldBe "record"
        get("comments", accountant).body!!["errors"][0]["code"].asText() shouldBe "required"
        create("comments", accountant, mapOf("body" to "x")).body!!["errors"][0]["field"].asText() shouldBe "record"
        val partner = partner(firm)
        val chat = create("messages", partner, mapOf("clientId" to someone(), "body" to "x"))
        val thread = "conversation:thread:${chat.body!!["data"]["threadId"].asText()}"
        comment(accountant, thread).status shouldBe 201
        get("comments?record=$thread", accountant).body!!["items"].size() shouldBe 1
        get("comments?record=$thread", partner(newFirm())).code shouldBe "not_found"
        val readOnly = member(firm, "read-only")
        get("comments?record=$thread", readOnly).code shouldBe "not_found"
        comment(readOnly, thread).code shouldBe "permission_missing"
    }

    @Test
    fun `only the author edits a comment, at the version read, and newly mentioned members are notified`() {
        val firm = newFirm()
        val author = accountant(firm)
        val other = accountant(firm)
        joined(other)
        val record = job()
        val written = comment(author, record)
        patch("comments/${written.id}", author, null, mapOf("body" to "Changed text")).status shouldBe 428
        patch("comments/${written.id}", other, "\"1\"", mapOf("body" to "Changed text")).code shouldBe "permission_missing"
        val edited = patch("comments/${written.id}", author, "\"1\"", mapOf("body" to "Changed text", "mentions" to listOf(other.sub)))
        edited.status shouldBe 200
        edited.etag shouldBe "\"2\""
        edited.body!!["body"].asText() shouldBe "Changed text"
        edited.body!!["editedAt"].isTextual shouldBe true
        patch("comments/${written.id}", author, "\"1\"", mapOf("body" to "Again")).code shouldBe "record_changed"
        patch("comments/${written.id}", author, "\"2\"", mapOf("record" to job())).body!!["errors"][0]["code"].asText() shouldBe "immutable"
        patch("comments/${written.id}", author, "\"2\"", mapOf("body" to "")).code shouldBe "validation_failed"
        notifications(written.id).size shouldBe 1
        patch("comments/${written.id}", author, "\"2\"", mapOf("body" to "Changed text")).etag shouldBe "\"2\""
        val lines =
            inFirm(firm) {
                jdbc
                    .sql("select kind, changes::text from record_activity where record_type = 'comment' and record_id = ? order by at, id")
                    .param(UUID.fromString(written.id))
                    .query { rs, _ -> rs.getString(1) + " " + rs.getString(2) }
                    .list()
            }
        lines shouldContainExactly listOf("created {}", "edited {body,mentions}")
        patch("comments/${written.id}", partner(newFirm()), "\"2\"", mapOf("body" to "x")).code shouldBe "not_found"
    }

    @Test
    fun `the author or a firm manager deletes a comment, its text is erased and a deleted line stays`() {
        val firm = newFirm()
        val author = accountant(firm)
        val other = accountant(firm)
        val record = job()
        val first = comment(author, record)
        delete("comments/${first.id}", other, "\"1\"").code shouldBe "permission_missing"
        delete("comments/${first.id}", author, null).status shouldBe 428
        delete("comments/${first.id}", author, "\"1\"").status shouldBe 204
        val second = comment(other, record)
        delete("comments/${second.id}", partner(firm), "\"1\"").status shouldBe 204
        val listed = get("comments?record=$record", author).body!!["items"]
        listed.size() shouldBe 2
        listed.forEach {
            it["body"].asText() shouldBe ""
            it["deletedAt"].isTextual shouldBe true
        }
        val sealed =
            inFirm(firm) {
                jdbc
                    .sql("select count(*) from sealed_content where record_type = 'comment' and record_id = ?")
                    .param(UUID.fromString(first.id))
                    .query(Int::class.java)
                    .single()
            }
        sealed shouldBe 0
        patch("comments/${first.id}", author, "\"2\"", mapOf("body" to "x")).code shouldBe "not_found"
        delete("comments/${first.id}", author, "\"2\"").code shouldBe "not_found"
    }

    @Test
    fun `a comment on a restricted client's record is hidden from members not assigned to it`() {
        val firm = newFirm()
        val partner = partner(firm)
        val accountant = accountant(firm)
        val client = UUID.randomUUID()
        val written = comment(partner, job(client))
        restrict(firm, client.toString(), partner.sub)
        patch("comments/${written.id}", accountant, "\"1\"", mapOf("body" to "x")).code shouldBe "not_found"
    }

    @Test
    fun `row-level security shows comments to their own firm only`() {
        val accountant = accountant(newFirm())
        comment(accountant, job()).status shouldBe 201
        val count = { firm: String? -> inFirm(firm) { jdbc.sql("select count(*) from comment").query(Int::class.java).single() } }
        (count(accountant.firm) > 0) shouldBe true
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
