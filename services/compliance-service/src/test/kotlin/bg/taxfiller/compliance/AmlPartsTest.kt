package bg.taxfiller.compliance

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** The parts of a file: answers and the rating, checks, beneficial owners (sealed, searchable by index), documents. */
class AmlPartsTest : ComplianceTestBase() {
    private val low = mapOf("country" to "BG", "cash" to "no", "pep" to "no", "owners" to "simple")
    private val owner =
        mapOf(
            "name" to "Примерен Собственик",
            "identifier" to "0000000000",
            "birthDate" to "1970-01-01",
            "country" to "BG",
            "sharePercent" to "51.00",
            "control" to "shares",
        )

    @Test
    fun `new answers recompute the rating, and the history names the fields only`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant)
        val path = "aml-files/${file.id}"
        put("$path/answers", accountant, file.ifMatch(), low + ("cash" to "maybe")).status shouldBe 400
        put("$path/answers", accountant, null, low).status shouldBe 428
        val medium = put("$path/answers", accountant, file.ifMatch(), low + ("country" to "NL"))
        medium.status shouldBe 200
        medium.body!!["data"]["rating"].asText() shouldBe "medium"
        medium.body!!["data"]["ratingReasons"].map { it.asText() } shouldContainExactly listOf("country")
        val history = get("$path/history", accountant).body!!["items"]
        history[0]["changes"].map { it.asText() } shouldContainExactly listOf("answers", "rating", "ratingReasons")
        history.toString() shouldNotContain "NL"
        put("$path/answers", accountant, file.ifMatch(), low).code shouldBe "record_changed"
    }

    @Test
    fun `a check records who and when, the register extract must be dated and recent`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}/checks"
        put("$path/unknown", accountant, file.ifMatch(), mapOf("done" to true)).status shouldBe 400
        put("$path/reg", accountant, file.ifMatch(), mapOf("done" to true)).body!!["errors"][0]["code"].asText() shouldBe "required"
        // test-quality: allow-clock the service checks these dates against the real day
        val old = LocalDate.now().minusMonths(7).toString()
        put("$path/reg", accountant, file.ifMatch(), mapOf("done" to true, "evidenceDate" to old)).code shouldBe "extract_too_old"
        // test-quality: allow-clock the service checks these dates against the real day
        val future = LocalDate.now().plusDays(3).toString()
        put("$path/id", accountant, file.ifMatch(), mapOf("done" to true, "evidenceDate" to future)).status shouldBe 400
        val done = put("$path/id", accountant, file.ifMatch(), mapOf("done" to true, "note" to "Seen in person"))
        done.status shouldBe 200
        val id = done.body!!["data"]["checks"].first { it["key"].asText() == "id" }
        id["doneBy"].asText() shouldBe accountant.sub
        id["doneAt"].isTextual shouldBe true
        val undone = put("$path/id", accountant, done.ifMatch(), mapOf("done" to false))
        undone.body!!["data"]["checks"].first { it["key"].asText() == "id" }.has("doneBy") shouldBe false
        undone.body!!["data"]["checks"].map { it["key"].asText() } shouldContainExactly listOf("id", "reg", "ubo", "funds", "pep", "rating")
        val screened = put("$path/pep", accountant, undone.ifMatch(), mapOf("done" to true, "note" to "Lists checked by hand"))
        screened.body!!["data"]["checks"].first { it["key"].asText() == "pep" }["doneBy"].asText() shouldBe accountant.sub
    }

    @Test
    fun `owners are sealed at rest, found by a whole identifier, edited and removed, and an add is idempotent`() {
        val firm = newFirm()
        val accountant = accountant(firm)
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}/owners"
        addPart(path, accountant, file.ifMatch(), owner - "name").status shouldBe 400
        val key = someone()
        val added = addPart(path, accountant, file.ifMatch(), owner, key)
        added.status shouldBe 201
        val owners = added.body!!["data"]["owners"]
        owners.size() shouldBe 1
        owners[0]["name"].asText() shouldBe "Примерен Собственик"
        val ownerId = owners[0]["id"].asText()
        added.body!!["data"].has("ownerIndex") shouldBe false
        val retry = addPart(path, accountant, file.ifMatch(), owner, key)
        retry.status shouldBe 201
        retry.body!!["data"]["owners"].size() shouldBe 1
        retry.version shouldBe added.version

        val stored = inFirm(firm) { jdbc.sql("select data::text from aml_file").query(String::class.java).single() }
        stored shouldNotContain "Примерен"
        stored shouldNotContain "0000000000"
        stored shouldNotContain "1970-01-01"
        stored shouldNotContain "simple"
        val sealed = inFirm(firm) { jdbc.sql("select payload from sealed_content").query(String::class.java).single() }
        sealed shouldNotContain "0000000000"
        get("aml-files/${file.id}/history", accountant).body!!.toString() shouldNotContain "Примерен"

        get("aml-files?q=0000000000", accountant).body!!["items"].map { it["id"].asText() } shouldContainExactly listOf(file.id)
        get("aml-files?q=примерен собственик", accountant).body!!["items"].size() shouldBe 1
        get("aml-files?q=000000", accountant).body!!["items"].size() shouldBe 0

        val edited = patch("$path/$ownerId", accountant, added.ifMatch(), mapOf("sharePercent" to "60.00", "id" to someone()))
        edited.status shouldBe 200
        edited.body!!["data"]["owners"][0]["sharePercent"].asText() shouldBe "60.00"
        edited.body!!["data"]["owners"][0]["id"].asText() shouldBe ownerId
        patch("$path/$ownerId", accountant, edited.ifMatch(), mapOf("sharePercent" to "lots")).status shouldBe 400
        patch("$path/${someone()}", accountant, edited.ifMatch(), mapOf("sharePercent" to "1")).status shouldBe 404
        delete("$path/${someone()}", accountant, edited.ifMatch()).status shouldBe 404
        val removed = delete("$path/$ownerId", accountant, edited.ifMatch())
        removed.status shouldBe 200
        removed.body!!["data"]["owners"].size() shouldBe 0
        get("aml-files?q=0000000000", accountant).body!!["items"].size() shouldBe 0
    }

    @Test
    fun `document references are kept once each and removed by document id`() {
        val accountant = accountant(newFirm())
        val file = newFile(accountant, low)
        val path = "aml-files/${file.id}/documents"
        val document = someone()
        addPart(path, accountant, file.ifMatch(), mapOf("documentId" to document, "kind" to "photo")).status shouldBe 400
        val added = addPart(path, accountant, file.ifMatch(), mapOf("documentId" to document, "kind" to "register_extract"))
        added.status shouldBe 201
        added.body!!["data"]["documents"][0]["addedAt"].isTextual shouldBe true
        val twice = addPart(path, accountant, added.ifMatch(), mapOf("documentId" to document, "kind" to "other"))
        twice.status shouldBe 409
        twice.code shouldBe "duplicate"
        delete("$path/${someone()}", accountant, added.ifMatch()).status shouldBe 404
        val removed = delete("$path/$document", accountant, added.ifMatch())
        removed.status shouldBe 200
        removed.body!!["data"]["documents"].size() shouldBe 0
        get("aml-files/${file.id}/history", accountant).body!!["items"][0]["changes"].map { it.asText() } shouldContainExactly
            listOf("documents")
        addPart(path, member(accountant.firm, "reception"), removed.ifMatch(), mapOf("documentId" to document, "kind" to "other"))
            .code shouldBe "permission_missing"
    }
}
