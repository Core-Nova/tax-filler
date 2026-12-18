package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.InvalidFieldValue
import bg.taxfiller.filing.service.FieldCorrections
import bg.taxfiller.filing.service.FieldValues
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** Field checks by the type a rule pack declares, and the count of corrected fields. */
class FieldValuesTest {
    private val ids = ToyIdentifiers()

    private fun norm(
        type: String,
        raw: Any?,
        options: List<String> = emptyList(),
    ) = FieldValues.normalize(type, raw, ids, options)

    private fun codeOf(
        type: String,
        raw: Any?,
        options: List<String> = emptyList(),
    ) = shouldThrow<InvalidFieldValue> { norm(type, raw, options) }.code

    @Test
    fun `money is stored with two places`() {
        norm("money", "12345.6") shouldBe "12345.60"
        norm("money", " 7 ") shouldBe "7.00"
        norm("money", "0.05") shouldBe "0.05"
    }

    @Test
    fun `money refuses signs, thousands separators, three places and numbers that are not text`() {
        listOf("-1", "1,000.00", "1.234", "abc", "", "12345678901234").forEach { codeOf("money", it) shouldBe "invalid_money" }
        codeOf("money", 12.5) shouldBe "invalid_money"
        codeOf("money", null) shouldBe "invalid_money"
    }

    @Test
    fun `year accepts text or a number in the nineteen or twenty hundreds`() {
        norm("year", "2026") shouldBe "2026"
        norm("year", 2025) shouldBe "2025"
        codeOf("year", "1899") shouldBe "invalid_year"
        codeOf("year", "26") shouldBe "invalid_year"
        codeOf("year", null) shouldBe "invalid_year"
    }

    @Test
    fun `dates are ISO and real`() {
        norm("date", " 2026-03-31 ") shouldBe "2026-03-31"
        codeOf("date", "2026-02-30") shouldBe "invalid_date"
        codeOf("date", "31.03.2026") shouldBe "invalid_date"
        codeOf("date", null) shouldBe "invalid_date"
    }

    @Test
    fun `checkbox takes a boolean or its text`() {
        norm("checkbox", true) shouldBe true
        norm("checkbox", "false") shouldBe false
        codeOf("checkbox", "yes") shouldBe "invalid_checkbox"
        codeOf("checkbox", 1) shouldBe "invalid_checkbox"
    }

    @Test
    fun `choice must be one of the options`() {
        norm("choice", " a ", listOf("a", "b")) shouldBe "a"
        codeOf("choice", "c", listOf("a", "b")) shouldBe "invalid_choice"
        codeOf("choice", "a") shouldBe "invalid_choice"
        codeOf("choice", 5, listOf("5")) shouldBe "invalid_choice"
    }

    @Test
    fun `text is trimmed, not empty and at most 500 characters`() {
        norm("text", "  Synthetic Ltd ") shouldBe "Synthetic Ltd"
        norm("text", "x".repeat(500)) shouldBe "x".repeat(500)
        codeOf("text", "x".repeat(501)) shouldBe "invalid_text"
        codeOf("text", "   ") shouldBe "invalid_text"
        codeOf("text", 3) shouldBe "invalid_text"
    }

    @Test
    fun `identifiers go through the scheme of the country and keep their type in the code`() {
        norm("egn", "1234567890") shouldBe "1234567890"
        norm("eik", "123 456 789") shouldBe "123456789"
        norm("iban", "ab12 cdef 0123456789") shouldBe "AB12CDEF0123456789"
        codeOf("egn", "123") shouldBe "invalid_egn"
        codeOf("eik", "1234567890") shouldBe "invalid_eik"
        codeOf("iban", 12) shouldBe "invalid_iban"
    }

    @Test
    fun `an unknown field type is refused`() {
        codeOf("hologram", "x") shouldBe "unknown_field_type"
    }

    @Test
    fun `blank means nothing typed`() {
        FieldValues.isBlank(null) shouldBe true
        FieldValues.isBlank("  ") shouldBe true
        FieldValues.isBlank("0") shouldBe false
        FieldValues.isBlank(false) shouldBe false
        FieldValues.isBlank(0) shouldBe false
    }

    @Test
    fun `corrections count fields that differ and ignore equal values written another way`() {
        val proposed =
            Json.tree(
                """[{"key":"amount","type":"money","value":"1200.5"},
                    {"key":"name","type":"text","value":"Synthetic Ltd"},
                    {"key":"year","type":"year","value":2026}]""",
            )
        val confirmed = mapOf<String, Any>("amount" to "1200.50", "name" to "Synthetic Co", "year" to "2026")
        FieldCorrections.count(proposed, confirmed, ids).let {
            it.total shouldBe 3
            it.corrected shouldBe 1
        }
    }

    @Test
    fun `a value the user added or removed counts as corrected, an empty scan field does not count`() {
        val proposed =
            Json.tree(
                """[{"key":"a","type":"text","value":"x"},{"key":"b","type":"text","value":null},{"key":"c","type":"text","value":" "}]""",
            )
        val counts = FieldCorrections.count(proposed, mapOf("b" to "typed"), ids)
        counts.total shouldBe 2
        counts.corrected shouldBe 2
    }

    @Test
    fun `a scanned value that fails its type is compared as it was read`() {
        val proposed = Json.tree("""[{"key":"amount","type":"money","value":"1,5"},{"nokey":1}]""")
        FieldCorrections.count(proposed, mapOf("amount" to "1.50"), ids).corrected shouldBe 1
        FieldCorrections.count(proposed, mapOf("amount" to "1,5"), ids).corrected shouldBe 0
    }

    @Test
    fun `a field without a type is compared raw and numbers keep their number form`() {
        val proposed = Json.tree("""[{"key":"n","value":5}]""")
        FieldCorrections.count(proposed, mapOf("n" to 5), ids).corrected shouldBe 0
    }
}
