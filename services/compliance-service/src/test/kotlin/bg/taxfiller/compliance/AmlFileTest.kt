package bg.taxfiller.compliance

import bg.taxfiller.messaging.ComplianceEvents
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** AML files: create, permissions, restricted clients, edits, the moves with their guards and locks, events, delete. */
class AmlFileTest : ComplianceTestBase() {
    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val high = mapOf("country" to "BG", "cash" to "yes", "pep" to "yes", "owners" to "simple")

    private fun checkKeys(file: Answer) = file.body!!["data"]["checks"].map { it["key"].asText() }

    private fun actions(file: Answer) = file.body!!["actions"].map { it["key"].asText() }

    @Test
    fun `an accountant starts a file, the rating follows the answers, and a retry makes nothing new`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val client = someone()
        val key = someone()
        val body = mapOf("clientId" to client, "answers" to low, "note" to "Referral")
        val created = create("aml-files", accountant, body, key)
        created.status shouldBe 201
        created.etag shouldBe "\"1\""
        created.body!!["type"].asText() shouldBe "aml_file"
        created.body!!["status"]["key"].asText() shouldBe "draft"
        val data = created.body!!["data"]
        data["clientId"].asText() shouldBe client
        data["rating"].asText() shouldBe "low"
        data["ratingReasons"].size() shouldBe 0
        data["preparedBy"].asText() shouldBe accountant.sub
        data["answers"]["cash"].asText() shouldBe "no"
        checkKeys(created) shouldContainExactly listOf("id", "reg", "ubo", "funds", "pep", "rating")
        actions(created) shouldContainExactly listOf("edit", "delete")
        created.body!!["lock"].isNull shouldBe true

        val again = create("aml-files", accountant, body, key)
        again.status shouldBe 201
        again.id shouldBe created.id
        get("aml-files", accountant).body!!["items"].size() shouldBe 1
        get("aml-files", accountant).body!!["counts"]["draft"].asInt() shouldBe 1
        get("aml-files?client=$client&rating=low", accountant).body!!["items"].size() shouldBe 1
        get("aml-files?rating=high", accountant).body!!["items"].size() shouldBe 0
        get("aml-files?rating=extreme", accountant).status shouldBe 400

        val twice = create("aml-files", accountant, mapOf("clientId" to client))
        twice.status shouldBe 409
        twice.code shouldBe "duplicate"
        create("aml-files", accountant, mapOf("note" to "x")).status shouldBe 400
        val unrated = newFile(accountant)
        unrated.body!!["data"].has("rating") shouldBe false
    }

    @Test
    fun `reception has no AML access, another firm and an unassigned member of a restricted client get 404`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(accountant, low)
        val reception = member(firm, "reception")
        create("aml-files", reception, mapOf("clientId" to someone())).code shouldBe "permission_missing"
        get("aml-files/${file.id}", reception).code shouldBe "permission_missing"
        get("aml-files/${file.id}", accountant(newFirm())).status shouldBe 404
        get("aml-files/${file.id}/history", partner(newFirm())).status shouldBe 404

        val restrictedClient = someone()
        val assigned = accountant(firm)
        restrict(firm, restrictedClient, assigned.sub)
        val hidden = newFile(assigned, low, restrictedClient)
        val other = accountant(firm)
        get("aml-files/${hidden.id}", other).status shouldBe 404
        patch("aml-files/${hidden.id}", other, hidden.ifMatch(), mapOf("note" to "x")).status shouldBe 404
        get("aml-files", other).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(file.id)
        val refused = create("aml-files", other, mapOf("clientId" to restrictedClient))
        refused.status shouldBe 400
        refused.body!!["errors"][0]["field"].asText() shouldBe "clientId"
        refused.body!!["errors"][0]["code"].asText() shouldBe "not_found"
        get("aml-files/${hidden.id}", assigned).status shouldBe 200
    }

    @Test
    fun `the header changes at the version read, server fields stay, and the history names the field`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}"
        patch(path, accountant, null, mapOf("note" to "x")).status shouldBe 428
        val edited =
            patch(
                path,
                accountant,
                file.ifMatch(),
                mapOf(
                    "note" to "Checked by phone",
                    "rating" to "high",
                    "nextReview" to "2027-01-31",
                ),
            )
        edited.status shouldBe 200
        edited.version shouldBe 2
        edited.body!!["data"]["rating"].asText() shouldBe "low"
        edited.body!!["data"]["nextReview"].asText() shouldBe "2027-01-31"
        val stale = patch(path, accountant, file.ifMatch(), mapOf("note" to "again"))
        stale.status shouldBe 409
        stale.code shouldBe "record_changed"
        stale.body!!["currentVersion"].asInt() shouldBe 2
        patch(path, accountant, edited.ifMatch(), mapOf("note" to "x".repeat(501))).status shouldBe 400
        val history = get("$path/history", accountant).body!!["items"]
        history.map { it["kind"].asText() } shouldContainExactly listOf("edited", "created")
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("nextReview", "note")
        history[0]["actorId"].asText() shouldBe accountant.sub
    }

    @Test
    fun `a file is submitted once its checks are done, locked, and approved by someone other than its preparer`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val file = newFile(preparer, low)
        val path = "aml-files/${file.id}"
        val early = move(path, preparer, file.ifMatch(), "submitted")
        early.status shouldBe 422
        early.code shouldBe "checks_incomplete"
        early.body!!["missing"].map { it.asText() } shouldContainExactly listOf("id", "reg", "ubo", "funds", "pep", "rating")
        val ready = completeChecks(file, preparer)
        actions(ready) shouldContainExactly listOf("submit", "edit", "delete")
        move(path, preparer, file.ifMatch(), "submitted").code shouldBe "record_changed"
        val submitted = move(path, preparer, ready.ifMatch(), "submitted")
        submitted.status shouldBe 200
        submitted.body!!["lock"]["reason"].asText() shouldBe "aml_submitted"
        actions(submitted) shouldContainExactly emptyList()
        actions(get(path, reviewer)) shouldContainExactly listOf("approve", "reject")
        val locked = patch(path, preparer, submitted.ifMatch(), mapOf("note" to "late"))
        locked.status shouldBe 409
        locked.code shouldBe "record_locked"
        locked.body!!["lockReason"].asText() shouldBe "aml_submitted"
        put("$path/answers", preparer, submitted.ifMatch(), high).code shouldBe "record_locked"
        move(path, preparer, submitted.ifMatch(), "approved").code shouldBe "reviewer_must_differ"

        val approved = move(path, reviewer, submitted.ifMatch(), "approved")
        approved.status shouldBe 200
        approved.body!!["status"]["key"].asText() shouldBe "approved"
        approved.body!!["lock"]["reason"].asText() shouldBe "aml_approved"
        approved.body!!["data"]["approvedBy"].asText() shouldBe reviewer.sub
        val today = LocalDate.now(java.time.ZoneId.of("Europe/Sofia"))
        approved.body!!["data"]["lastReview"].asText() shouldBe today.toString()
        approved.body!!["data"]["nextReview"].asText() shouldBe today.plusYears(2).toString()
        actions(approved) shouldContainExactly listOf("rereview")

        outboxWhere(ComplianceEvents.AML_SUBMITTED, "amlFileId", file.id).single()["rating"].asText() shouldBe "low"
        outboxWhere(ComplianceEvents.AML_HIGH_RISK, "amlFileId", file.id).size shouldBe 0
        val event = outboxWhere(ComplianceEvents.AML_APPROVED, "amlFileId", file.id).single()
        event["clientId"].asText() shouldBe file.body!!["data"]["clientId"].asText()
        event["actorId"].asText() shouldBe reviewer.sub
        event.has("answers") shouldBe false
        historyMoves(path, reviewer).take(2) shouldContainExactly listOf("approved", "submitted")
        get("aml-files?dueBefore=${today.plusYears(3)}", reviewer).body!!["items"].size() shouldBe 1
        get("aml-files?dueBefore=${today.plusYears(1)}", reviewer).body!!["items"].size() shouldBe 0
        get("aml-files?dueBefore=soon", reviewer).status shouldBe 400
    }

    @Test
    fun `a high-risk file needs the partner, who then ticks the partner check`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val partner = partner(firm)
        val file = newFile(preparer, high)
        file.body!!["data"]["rating"].asText() shouldBe "high"
        file.body!!["data"]["ratingReasons"].map { it.asText() } shouldContainExactly listOf("cash", "pep")
        checkKeys(file) shouldContainExactly listOf("id", "reg", "ubo", "funds", "pep", "rating", "partner")
        put("aml-files/${file.id}/checks/partner", preparer, file.ifMatch(), mapOf("done" to true)).status shouldBe 400
        val path = "aml-files/${file.id}"
        val submitted = move(path, preparer, completeChecks(file, preparer).ifMatch(), "submitted")
        submitted.status shouldBe 200
        outboxWhere(ComplianceEvents.AML_HIGH_RISK, "amlFileId", file.id).single()["rating"].asText() shouldBe "high"
        actions(get(path, reviewer)) shouldContainExactly listOf("reject")
        move(path, reviewer, submitted.ifMatch(), "approved").code shouldBe "partner_only"
        actions(get(path, partner)) shouldContainExactly listOf("approve", "reject")
        val approved = move(path, partner, submitted.ifMatch(), "approved")
        approved.status shouldBe 200
        val partnerCheck = approved.body!!["data"]["checks"].first { it["key"].asText() == "partner" }
        partnerCheck["done"].asBoolean() shouldBe true
        partnerCheck["doneBy"].asText() shouldBe partner.sub
        val today = LocalDate.now(java.time.ZoneId.of("Europe/Sofia"))
        approved.body!!["data"]["nextReview"].asText() shouldBe today.plusMonths(6).toString()
    }

    @Test
    fun `a politically exposed person alone needs the partner, on the first review and on a re-review`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val partner = partner(firm)
        val pep = low + ("pep" to "yes")
        val first = newFile(preparer, pep)
        first.body!!["data"]["rating"].asText() shouldBe "high"
        checkKeys(first).last() shouldBe "partner"
        val submitted = move("aml-files/${first.id}", preparer, completeChecks(first, preparer).ifMatch(), "submitted")
        move("aml-files/${first.id}", reviewer, submitted.ifMatch(), "approved").code shouldBe "partner_only"
        move("aml-files/${first.id}", partner, submitted.ifMatch(), "approved").status shouldBe 200

        val ordinary = newFile(preparer, low)
        val path = "aml-files/${ordinary.id}"
        val sent = move(path, preparer, completeChecks(ordinary, preparer).ifMatch(), "submitted")
        val reopened = move(path, reviewer, move(path, reviewer, sent.ifMatch(), "approved").ifMatch(), "rereview")
        val changed = put("$path/answers", preparer, reopened.ifMatch(), pep)
        changed.body!!["data"]["rating"].asText() shouldBe "high"
        val again = move(path, preparer, completeChecks(changed, preparer).ifMatch(), "submitted")
        move(path, reviewer, again.ifMatch(), "approved").code shouldBe "partner_only"
        val approved = move(path, partner, again.ifMatch(), "approved")
        approved.status shouldBe 200
        val partnerCheck = approved.body!!["data"]["checks"].first { it["key"].asText() == "partner" }
        partnerCheck["doneBy"].asText() shouldBe partner.sub
    }

    @Test
    fun `a file rated before the rule is rated again when it is submitted or approved`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val partner = partner(firm)
        val file = newFile(preparer, low + ("pep" to "yes"))
        val path = "aml-files/${file.id}"
        val ready = completeChecks(file, preparer)
        storedAsMedium(firm, file)
        val submitted = move(path, preparer, ready.ifMatch(), "submitted")
        submitted.body!!["data"]["rating"].asText() shouldBe "high"
        checkKeys(submitted).last() shouldBe "partner"

        storedAsMedium(firm, file)
        move(path, reviewer, submitted.ifMatch(), "approved").status shouldBe 403
        val approved = move(path, partner, submitted.ifMatch(), "approved")
        approved.status shouldBe 200
        approved.body!!["data"]["rating"].asText() shouldBe "high"
    }

    /** The stored rating as an earlier release left it: `medium`, no `partner` check. */
    private fun storedAsMedium(
        firm: String,
        file: Answer,
    ) {
        inFirm(firm) {
            jdbc
                .sql(
                    "update aml_file set data = jsonb_set(jsonb_set(data, '{rating}', '\"medium\"'), '{checks}', " +
                        "jsonb_path_query_array(data, '$.checks[*] ? (@.key != \"partner\")')) where id = cast(? as uuid)",
                ).param(file.id)
                .update()
        }
    }

    @Test
    fun `a rejection needs a comment, is final, and a re-review starts the checks again`() {
        val firm = newFirm()
        val preparer = accountant(firm)
        val reviewer = accountant(firm)
        val rejectedFile = newFile(preparer, low)
        val path = "aml-files/${rejectedFile.id}"
        val submitted = move(path, preparer, completeChecks(rejectedFile, preparer).ifMatch(), "submitted")
        move(path, reviewer, submitted.ifMatch(), "rejected").body!!["errors"][0]["field"].asText() shouldBe "input.comment"
        val rejected = move(path, reviewer, submitted.ifMatch(), "rejected", mapOf("comment" to "Source of funds unclear"))
        rejected.status shouldBe 200
        rejected.body!!["lock"]["reason"].asText() shouldBe "aml_rejected"
        move(path, reviewer, rejected.ifMatch(), "approved").code shouldBe "transition_not_allowed"
        get("$path/history", reviewer).body!!["items"][0]["note"].asText() shouldBe "Source of funds unclear"
        newFile(preparer, low, rejectedFile.body!!["data"]["clientId"].asText()).status shouldBe 201

        val file = newFile(preparer, low)
        val filePath = "aml-files/${file.id}"
        val approved =
            move(filePath, reviewer, move(filePath, preparer, completeChecks(file, preparer).ifMatch(), "submitted").ifMatch(), "approved")
        val reopened = move(filePath, reviewer, approved.ifMatch(), "rereview")
        reopened.status shouldBe 200
        reopened.body!!["lock"].isNull shouldBe true
        reopened.body!!["data"]["checks"].all { !it["done"].asBoolean() } shouldBe true
        reopened.body!!["data"].has("approvedBy") shouldBe false
        reopened.body!!["data"]["lastReview"].isTextual shouldBe true
        val again = move(filePath, reviewer, completeChecks(reopened, reviewer).ifMatch(), "submitted")
        again.body!!["data"]["preparedBy"].asText() shouldBe reviewer.sub
        move(filePath, reviewer, again.ifMatch(), "approved").code shouldBe "reviewer_must_differ"
        move(filePath, preparer, again.ifMatch(), "approved").status shouldBe 200
        create("aml-files", preparer, mapOf("clientId" to file.body!!["data"]["clientId"].asText())).status shouldBe 201
    }

    @Test
    fun `only a draft is deleted, at the version read`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val draft = newFile(accountant, low)
        delete("aml-files/${draft.id}", accountant, "\"9\"").code shouldBe "record_changed"
        delete("aml-files/${draft.id}", accountant, draft.ifMatch()).status shouldBe 204
        get("aml-files/${draft.id}", accountant).status shouldBe 404
        inFirm(firm) { jdbc.sql("select count(*) from sealed_content").query(Int::class.java).single() } shouldBe 0

        val file = newFile(accountant, low)
        val submitted = move("aml-files/${file.id}", accountant, completeChecks(file, accountant).ifMatch(), "submitted")
        val refused = delete("aml-files/${file.id}", accountant, submitted.ifMatch())
        refused.status shouldBe 409
        refused.code shouldBe "delete_not_allowed"
        refused.body!!["reason"].asText() shouldBe "not_draft"
    }
}
