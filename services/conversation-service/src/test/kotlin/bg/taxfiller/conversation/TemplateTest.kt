package bg.taxfiller.conversation

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/** Templates and snippets: who reads and changes them, placeholders, moves, delete rules, history, lists and RLS. */
class TemplateTest : ConversationTestBase() {
    private fun template(
        who: Member,
        name: String = "Document reminder",
        extra: Map<String, Any?> = emptyMap(),
        key: String = someone(),
    ): Answer =
        create(
            "templates",
            who,
            mapOf(
                "kind" to "template",
                "category" to "mail",
                "name" to name,
                "subject" to "Documents for {{entity}}",
                "body" to "Hello {{client}}, please send {{documents}} by {{deadline}}. Thank you, {{client}}.",
                "language" to "bg",
            ) + extra,
            key,
        )

    @Test
    fun `a partner makes a template, its placeholders are listed, and a retry makes nothing new`() {
        val partner = partner(newFirm())
        val key = someone()
        val sentVariables = mapOf("variables" to listOf("made-up"))
        val created = template(partner, extra = sentVariables, key = key)
        created.status shouldBe 201
        created.etag shouldBe "\"1\""
        created.body!!["status"]["key"].asText() shouldBe "draft"
        created.body!!["data"]["variables"].map { it.asText() } shouldContainExactly listOf("entity", "client", "documents", "deadline")
        created.body!!["actions"].map { it["key"].asText() } shouldContainExactly listOf("publish", "edit", "delete")
        created.body!!["links"]["self"].asText() shouldBe "/v1/templates/${created.id}"
        template(partner, extra = sentVariables, key = key).id shouldBe created.id
        get("templates", partner).body!!["items"].size() shouldBe 1
    }

    @Test
    fun `every member reads templates, only firm manage changes them, another firm sees none`() {
        val firm = newFirm()
        val partner = partner(firm)
        val created = template(partner)
        val path = "templates/${created.id}"
        for (reader in listOf(accountant(firm), member(firm, "reception"), member(firm, "read-only"))) {
            get(path, reader).status shouldBe 200
            get("$path/history", reader).status shouldBe 200
            get(path, reader).body!!["actions"].size() shouldBe 0
        }
        template(accountant(firm)).code shouldBe "partner_only"
        patch(path, accountant(firm), created.ifMatch(), mapOf("name" to "Other")).code shouldBe "partner_only"
        move(path, member(firm, "reception"), created.ifMatch(), "live").code shouldBe "partner_only"
        delete(path, member(firm, "read-only"), created.ifMatch()).status shouldBe 403
        get(path, partner(newFirm())).status shouldBe 404
        get("templates", partner(newFirm())).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `a snippet has no subject, and edits need the version read`() {
        val partner = partner(newFirm())
        val snippet =
            create("templates", partner, mapOf("kind" to "snippet", "name" to "Sign-off", "subject" to "No", "body" to "Kind regards"))
        snippet.status shouldBe 400
        snippet.body!!["errors"][0]["field"].asText() shouldBe "subject"
        val ok = create("templates", partner, mapOf("kind" to "snippet", "name" to "Sign-off", "body" to "Kind regards, {{member}}"))
        ok.status shouldBe 201
        ok.body!!["data"]["variables"].map { it.asText() } shouldContainExactly listOf("member")
        val path = "templates/${ok.id}"
        patch(path, partner, null, mapOf("name" to "Other")).status shouldBe 428
        val edited = patch(path, partner, ok.ifMatch(), mapOf("body" to "Best wishes", "category" to "request"))
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"]["variables"].size() shouldBe 0
        val stale = patch(path, partner, ok.ifMatch(), mapOf("name" to "Again"))
        stale.status shouldBe 409
        stale.code shouldBe "record_changed"
        val history = get("$path/history", partner).body!!["items"]
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("body", "category", "variables")
    }

    @Test
    fun `a template is published, archived and restored, and only a draft is deleted`() {
        val partner = partner(newFirm())
        val created = template(partner)
        val path = "templates/${created.id}"
        move(path, partner, created.ifMatch(), "archived").code shouldBe "transition_not_allowed"
        val live = move(path, partner, created.ifMatch(), "live")
        live.body!!["status"]["key"].asText() shouldBe "live"
        val refused = delete(path, partner, live.ifMatch())
        refused.status shouldBe 409
        refused.code shouldBe "delete_not_allowed"
        refused.body!!["reason"].asText() shouldBe "published"
        val archived = move(path, partner, live.ifMatch(), "archived")
        val restored = move(path, partner, archived.ifMatch(), "live")
        restored.body!!["status"]["key"].asText() shouldBe "live"
        historyMoves(path, partner) shouldContainExactly listOf("live", "archived", "live", "-")

        val draft = template(partner, "Another")
        delete("templates/${draft.id}", partner, "\"5\"").code shouldBe "record_changed"
        delete("templates/${draft.id}", partner, draft.ifMatch()).status shouldBe 204
        get("templates/${draft.id}", partner).status shouldBe 404
    }

    @Test
    fun `the list filters by status, kind and category and finds part of a name`() {
        val partner = partner(newFirm())
        val first = template(partner, "Year-end reminder")
        move("templates/${first.id}", partner, first.ifMatch(), "live")
        template(partner, "Welcome", mapOf("category" to "request"))
        create("templates", partner, mapOf("kind" to "snippet", "name" to "Sign-off", "body" to "Kind regards"))
        get("templates?status=live", partner).body!!["items"].size() shouldBe 1
        get("templates", partner).body!!["counts"]["draft"].asInt() shouldBe 2
        get("templates?kind=snippet", partner).body!!["items"].size() shouldBe 1
        get("templates?category=request", partner).body!!["items"][0]["data"]["name"].asText() shouldBe "Welcome"
        get("templates?q=year-END", partner).body!!["items"].size() shouldBe 1
        get("templates", partner).body!!["items"].map { it["data"]["name"].asText() } shouldContainExactly
            listOf("Sign-off", "Welcome", "Year-end reminder")
        get("templates?sort=-name", partner).body!!["items"][0]["data"]["name"].asText() shouldBe "Year-end reminder"
    }

    @Test
    fun `row-level security shows a query only the templates of the firm it bound`() {
        val partner = partner(newFirm())
        val created = template(partner)
        val count = { firm: String? ->
            inFirm(firm) {
                jdbc
                    .sql("select count(*) from template where id = ?")
                    .param(UUID.fromString(created.id))
                    .query(Int::class.java)
                    .single()
            }
        }
        count(partner.firm) shouldBe 1
        count(newFirm()) shouldBe 0
        count(null) shouldBe 0
    }
}
