package bg.taxfiller.accounting.vat

import bg.taxfiller.accounting.AccountingTestBase
import bg.taxfiller.accounting.someone
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Ledger entries: amounts as decimal strings, duplicates, bulk actions, pages and the lock of a checked month. */
class VatEntryTest : AccountingTestBase() {
    @Test
    fun `an entry starts as a draft with its amounts in two places`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val entry = newEntry(who, period.id, mapOf("amounts" to mapOf("11" to "100.5", "9" to "100.5", "12" to "20.10")))
        val data = entry.body!!["data"]
        entry.body["status"]["key"].asText() shouldBe "draft"
        data["source"].asText() shouldBe "typed"
        data["ledger"].asText() shouldBe "sales"
        data["amounts"].fieldNames().asSequence().toList() shouldContainExactly listOf("9", "11", "12")
        data["amounts"]["11"].isTextual shouldBe true
        data["amounts"]["11"].asText() shouldBe "100.50"
    }

    @Test
    fun `an amount with three places, a wrong column and a half-named document are refused by field`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val wrong = sale("1") + mapOf("periodId" to period.id, "amounts" to mapOf("11" to "1.001", "x" to "1"))
        create("vat/entries", who, wrong).body!!["errors"].map { it["field"].asText() } shouldContainExactly
            listOf("amounts.11", "amounts.x")
        val half = sale("1") + mapOf("periodId" to period.id, "documentId" to someone())
        create("vat/entries", who, half).body!!["errors"][0]["field"].asText() shouldBe "documentVersion"
    }

    @Test
    fun `the same partner, type and number is a duplicate until a person accepts it`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val first = readyEntry(who, period.id, mapOf("documentNumber" to "0000000042"))
        val second = newEntry(who, period.id, mapOf("documentNumber" to "42", "partnerId" to "bg 000000000"))
        second.body!!["data"]["duplicates"].asInt() shouldBe 1
        move("vat/entries/${second.id}", who, second.ifMatch(), "ready").code shouldBe "duplicate_entry"
        get("vat/entries?period=${period.id}&duplicates=true", who).body!!["items"].map { it["id"].asText() } shouldContainExactlyInAnyOrder
            listOf(first.id, second.id)
        newEntry(who, period.id, mapOf("documentNumber" to "42", "documentType" to "03")).body!!["data"]["duplicates"].asInt() shouldBe 0
        newEntry(who, period.id, mapOf("documentNumber" to "")).body!!["data"]["duplicates"].asInt() shouldBe 0
        val accepted = patch("vat/entries/${second.id}", who, second.ifMatch(), mapOf("acceptDuplicate" to true))
        move("vat/entries/${second.id}", who, accepted.ifMatch(), "ready").status shouldBe 200
    }

    @Test
    fun `one document stands once in each ledger`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val document = mapOf("documentId" to someone(), "documentVersion" to 2)
        val entry = newEntry(who, period.id, document)
        entry.body!!["data"]["source"].asText() shouldBe "document"
        create("vat/entries", who, sale("9") + document + ("periodId" to period.id)).code shouldBe "duplicate_entry"
        newEntry(who, period.id, document + ("ledger" to "purchases")).status shouldBe 201
        delete("vat/entries/${entry.id}", who, entry.ifMatch()).status shouldBe 204
        newEntry(who, period.id, document).status shouldBe 201
    }

    @Test
    fun `a bulk action answers for each entry and leaves the others alone`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val plain = newEntry(who, period.id)
        val twin = newEntry(who, period.id, mapOf("documentNumber" to "7"))
        val other = newEntry(who, period.id, mapOf("documentNumber" to "7"))
        val foreign = newEntry(who, newPeriod(who).id)
        val body = mapOf("action" to "mark_ready", "ids" to listOf(plain.id, twin.id, foreign.id))
        val answer = post("vat/periods/${period.id}/entries/bulk", who, body).body!!
        answer["done"].asInt() shouldBe 1
        answer["results"].associate { it["id"].asText() to it["problem"].asText("") } shouldBe
            mapOf(plain.id to "", twin.id to "duplicate_entry", foreign.id to "not_found")
        val exclude = mapOf("action" to "exclude", "ids" to listOf(other.id))
        post("vat/periods/${period.id}/entries/bulk", who, exclude).body!!["done"].asInt() shouldBe 1
        post("vat/periods/${period.id}/entries/bulk", who, body)
            .body!!["results"]
            .first {
                it["id"].asText() == twin.id
            }["status"]
            .asText() shouldBe
            "ready"
        post("vat/periods/${period.id}/entries/bulk", who, body + ("action" to "erase")).status shouldBe 400
        post("vat/periods/${period.id}/entries/bulk", who, body + ("ids" to List(501) { someone() })).status shouldBe 400
    }

    @Test
    fun `pages follow each other without gaps, undated entries last`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val days = listOf("2026-03-05", "2026-03-01", "2026-03-05", null, "2026-03-09")
        days.forEach { newEntry(who, period.id, mapOf("documentDate" to it)) }
        val seen = mutableListOf<String>()
        var cursor: String? = null
        do {
            val page = get("vat/entries?period=${period.id}&limit=2" + cursor?.let { "&cursor=$it" }.orEmpty(), who).body!!
            (page.has("counts")) shouldBe (cursor == null)
            seen += page["items"].map { it["data"]["documentDate"].asText("") }
            cursor = page["nextCursor"].takeUnless { it.isNull }?.asText()
        } while (cursor != null)
        seen shouldContainExactly listOf("2026-03-01", "2026-03-05", "2026-03-05", "2026-03-09", "")
        get("vat/entries?limit=501", who).status shouldBe 400
        get("vat/entries?ledger=none", who).status shouldBe 400
        get("vat/entries?period=${period.id}&q=ПАРТНЬОР", who).body!!["items"].size() shouldBe 5
    }

    @Test
    fun `an entry of a checked month does not change`() {
        val who = accountant(newFirm())
        val period = newPeriod(who)
        val entry = readyEntry(who, period.id)
        period(period.id, who, "checked").status shouldBe 200
        val locked = patch("vat/entries/${entry.id}", who, entry.ifMatch(), mapOf("subject" to "Услуга"))
        locked.code shouldBe "record_locked"
        locked.body!!["lockReason"].asText() shouldBe "vat_period_checked"
        delete("vat/entries/${entry.id}", who, entry.ifMatch()).code shouldBe "record_locked"
        create("vat/entries", who, sale("5") + ("periodId" to period.id)).code shouldBe "record_locked"
        val shown = get("vat/entries/${entry.id}", who).body!!
        shown["actions"].size() shouldBe 0
        shown["lock"]["reason"].asText() shouldBe "vat_period_checked"
        period(period.id, who, "open").status shouldBe 200
        patch("vat/entries/${entry.id}", who, entry.ifMatch(), mapOf("subject" to "Услуга")).status shouldBe 200
    }
}
