package bg.taxfiller.billing

import bg.taxfiller.billing.config.BillingProperties.Plans.Plan
import bg.taxfiller.billing.config.PlanCatalogueLoader
import bg.taxfiller.billing.service.ConfiguredPlanCatalogue
import bg.taxfiller.common.CurrencyCalendar
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Instant
import java.time.ZoneId

/** V31: the plan catalogue is checked at start-up, and a plan is on offer only in the years of its currency (Sofia calendar). */
class PlanCatalogueLoaderTest {
    private val currencies = setOf("BGN", "EUR")
    private val good = Plan(price = "12.50", currency = "EUR", termDays = 30, termsVersion = "2027-01")

    @Test
    fun `a valid catalogue becomes the offers, and an empty one offers nothing`() {
        val offer = PlanCatalogueLoader.offers(mapOf("monthly" to good), currencies).single()
        offer.key shouldBe "monthly"
        offer.price shouldBe BigDecimal("12.50")
        offer.currency shouldBe "EUR"
        offer.termDays shouldBe 30
        offer.termsVersion shouldBe "2027-01"
        PlanCatalogueLoader.offers(emptyMap(), currencies).shouldBeEmpty()
    }

    @Test
    fun `a bad plan stops the start, naming the plan and the field but not the value`() {
        val bad =
            mapOf(
                "free" to good.copy(price = "0"),
                "cents" to good.copy(price = "1.005"),
                "words" to good.copy(price = "twelve"),
                "dollars" to good.copy(currency = "USD"),
                "endless" to good.copy(termDays = 0),
                "no-terms" to good.copy(termsVersion = ""),
                "Bad Key" to good,
            )
        val message = shouldThrow<IllegalStateException> { PlanCatalogueLoader.offers(bad, currencies) }.message!!
        listOf(
            "free.price",
            "cents.price",
            "words.price",
            "dollars.currency",
            "endless.term-days",
            "no-terms.terms-version",
            "Bad Key: the key",
        ).forEach { message shouldContain it }
        message shouldNotContain "twelve"
        message shouldNotContain "USD"
    }

    @Test
    fun `an unset price is refused, so a plan is never sold for nothing`() {
        shouldThrow<IllegalStateException> { PlanCatalogueLoader.offers(mapOf("annual" to Plan()), currencies) }
    }

    @Test
    fun `a plan is offered in the years of its currency, by the Sofia calendar`() {
        val offers =
            PlanCatalogueLoader.offers(
                mapOf("leva" to good.copy(currency = "BGN"), "euro" to good),
                currencies,
            )
        val catalogue = ConfiguredPlanCatalogue(offers, CurrencyCalendar(mapOf(1999 to "BGN", 2026 to "EUR")), ZoneId.of("Europe/Sofia"))
        // 21:59:59Z on 31 December 2025 is 23:59:59 in Sofia: still 2025, leva
        val lastLevaSecond = Instant.parse("2025-12-31T21:59:59Z")
        catalogue.offered(lastLevaSecond).map { it.key } shouldBe listOf("leva")
        catalogue.offer("euro", lastLevaSecond) shouldBe null
        // 22:00Z is midnight in Sofia: 2026, euro
        val firstEuroSecond = Instant.parse("2025-12-31T22:00:00Z")
        catalogue.offered(firstEuroSecond).map { it.key } shouldBe listOf("euro")
        catalogue.offer("leva", firstEuroSecond) shouldBe null
        catalogue.offer("none", firstEuroSecond) shouldBe null
        catalogue.offered(Instant.parse("1990-06-01T00:00:00Z")).shouldBeEmpty()
    }
}
