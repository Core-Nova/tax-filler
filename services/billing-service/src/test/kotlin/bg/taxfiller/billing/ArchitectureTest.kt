package bg.taxfiller.billing

import bg.taxfiller.billing.model.InvoiceMath
import bg.taxfiller.billing.model.RecordKinds
import bg.taxfiller.testing.assertEveryEndpointDeclaresAccess
import bg.taxfiller.testing.assertLayeredArchitecture
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class ArchitectureTest {
    @Test
    fun `layers follow the code guidelines`() {
        assertLayeredArchitecture("bg.taxfiller.billing")
    }

    @Test
    fun `every endpoint declares what it needs`() {
        assertEveryEndpointDeclaresAccess("bg.taxfiller.billing")
    }

    @Test
    fun `every record type is known by the type its routes check`() {
        RecordKinds.ALL.of("invoice")?.type shouldBe "invoice"
        RecordKinds.ALL.of("extra_work")?.type shouldBe "extra_work"
    }

    @Test
    fun `line amounts round half up to cents and the currency follows the year`() {
        val line = InvoiceMath.line(BigDecimal("3"), BigDecimal("0.335"), BigDecimal("20"))
        line.net shouldBe BigDecimal("1.01")
        line.vat shouldBe BigDecimal("0.20")
        line.total shouldBe BigDecimal("1.21")
        InvoiceMath.currencyOf(2025) shouldBe "BGN"
        InvoiceMath.currencyOf(2026) shouldBe "EUR"
    }
}
