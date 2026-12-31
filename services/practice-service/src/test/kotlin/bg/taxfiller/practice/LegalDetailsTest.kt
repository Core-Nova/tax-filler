package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The firm's legal details (V45): who reads and sets them, what is missing, versions and the values refused. */
class LegalDetailsTest : JourneyTestBase() {
    @Test
    fun `a partner sets the details, which say what is missing until they are complete`() {
        val firm = newFirm()
        val partner = partner(firm)
        val empty = get("firm-legal-details", partner)
        empty.status shouldBe 200
        empty.body!!["version"].asInt() shouldBe 0
        empty.body!!["complete"].asBoolean() shouldBe false

        val half = putDetails(partner, mapOf("name" to " Example Ledger OOD ", "vatRegistered" to true))
        half.status shouldBe 200
        half.body!!["name"].asText() shouldBe "Example Ledger OOD"
        half.body!!["missing"].map { it.asText() } shouldContainExactly
            listOf("seat", "address", "phone", "email", "registerEntry", "vatNumber")

        putDetails(partner, details()).status shouldBe 428
        putDetails(partner, details(), "\"7\"").code shouldBe "record_changed"
        val whole = putDetails(partner, details(), half.ifMatch())
        whole.body!!["complete"].asBoolean() shouldBe true
        whole.body!!["missing"].size() shouldBe 0
        whole.body!!["version"].asInt() shouldBe 2
    }

    @Test
    fun `only who manages the firm sets them, members read them, contacts and other firms do not`() {
        val firm = newFirm()
        val partner = partner(firm)
        putDetails(partner, details()).status shouldBe 200
        putDetails(accountant(firm), details(), "\"1\"").status shouldBe 403
        get("firm-legal-details", accountant(firm)).body!!["name"].asText() shouldBe "Example Ledger OOD"
        val contact = Member(someone(), firm, tokens.member(someone(), firm, listOf("contact")))
        get("firm-legal-details", contact).status shouldBe 404
        get("firm-legal-details", partner(newFirm())).body!!["name"].isNull shouldBe true
    }

    @Test
    fun `a line break, a wrong address or a VAT number of a firm not registered is refused`() {
        val partner = partner(newFirm())
        putDetails(partner, details() + mapOf("name" to "Example\nLedger")).fields() shouldContain "name"
        putDetails(partner, details() + mapOf("email" to "nobody")).fields() shouldContain "email"
        putDetails(partner, details() + mapOf("vatNumber" to "BG000000000")).fields() shouldContain "vatNumber"
        putDetails(partner, details() + mapOf("vatRegistered" to true, "vatNumber" to "000")).fields() shouldContain "vatNumber"
    }

    private fun Answer.fields(): List<String> = body!!["errors"].map { it["field"].asText() }
}
