package bg.taxfiller.jurisdictions.bg.form

import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class FormPathTest {
    private val tree: Map<String, Any?> =
        mapOf(
            "total" to BigDecimal("10.00"),
            "tax" to mapOf("due" to BigDecimal("3.00")),
            "items" to
                listOf(
                    mapOf("kind" to "A", "amount" to BigDecimal("1.00"), "refs" to listOf("item:1")),
                    mapOf("kind" to "B", "amount" to BigDecimal("2.00"), "refs" to listOf("item:2")),
                    mapOf("kind" to "A", "amount" to BigDecimal("4.00"), "refs" to listOf("item:3")),
                ),
        )

    private fun values(path: String) = FormPath.parse(path).resolve(tree).map { it.value }

    @Test
    fun `a field and a nested field are read`() {
        values("total") shouldBe listOf(BigDecimal("10.00"))
        values("tax.due") shouldBe listOf(BigDecimal("3.00"))
    }

    @Test
    fun `brackets go through every element`() {
        values("items[].amount") shouldBe listOf(BigDecimal("1.00"), BigDecimal("2.00"), BigDecimal("4.00"))
    }

    @Test
    fun `a filter keeps the elements whose field equals the value`() {
        values("items[kind=A].amount") shouldBe listOf(BigDecimal("1.00"), BigDecimal("4.00"))
        values("items[kind=Z].amount") shouldBe emptyList()
    }

    @Test
    fun `refs come from the element and from the root before any element`() {
        val reached = FormPath.parse("items[kind=B].amount").resolve(tree, listOf("income:x"))
        reached.single().refs shouldBe listOf("item:2")
        FormPath
            .parse("total")
            .resolve(tree, listOf("income:x"))
            .single()
            .refs shouldBe listOf("income:x")
    }

    @Test
    fun `the path says whether it reaches several values`() {
        FormPath.parse("total").isMulti shouldBe false
        FormPath.parse("items[kind=A].amount").isMulti shouldBe true
        FormPath.parse("items[kind=A].amount").hasEach shouldBe false
        FormPath.parse("items[].amount").hasEach shouldBe true
        FormPath.parse("items[kind=A]").endsInList shouldBe true
        FormPath.parse("tax.due").endsInList shouldBe false
        FormPath.parse("items[kind=A].amount").filters shouldBe listOf(PathFilter("kind", "A"))
    }

    @Test
    fun `an unknown field, a non-list and a bad filter field are refused`() {
        shouldThrow<FormPathException> { values("nothing") }
        shouldThrow<FormPathException> { values("total[]") }
        shouldThrow<FormPathException> { values("items[colour=A].amount") }
        shouldThrow<FormPathException> { values("total.more") }
    }

    @Test
    fun `text that is not the path language is refused`() {
        listOf("", "a..b", "a.b()", "a[b", "a[x=y z]", "a[=1]", "1a", "a.b[x=y=z]").forEach {
            shouldThrow<FormPathException> { FormPath.parse(it) }
        }
    }

    @Test
    fun `any filter value passes when the pack check asks for it`() {
        FormPath.parse("items[kind=Z].amount").resolve(tree, anyFilterValue = true).size shouldBe 3
    }
}
