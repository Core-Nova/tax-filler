package bg.taxfiller.practice.unit

import bg.taxfiller.common.CurrencyCalendar
import bg.taxfiller.practice.model.LeadKind
import bg.taxfiller.practice.model.RecordChange
import bg.taxfiller.practice.model.ValidationFailedException
import bg.taxfiller.practice.service.Draft
import bg.taxfiller.practice.service.LeadConversion
import bg.taxfiller.practice.service.LeadRules
import bg.taxfiller.practice.service.dateIn
import bg.taxfiller.practice.service.requireCurrencyOfYear
import bg.taxfiller.practice.service.totalOf
import bg.taxfiller.records.AccessProjection
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.`when`
import java.time.LocalDate
import java.util.UUID

/** Money and dates of fees (decimals, one currency) and the rules of the lead pipeline (AF39). */
class FeesAndLeadsTest {
    private val currencies = CurrencyCalendar(mapOf(2020 to "BGN", 2026 to "EUR"))

    private fun fee(
        amount: String,
        currency: String = "EUR",
    ) = Json.obj("""{"amount":"$amount","currency":"$currency"}""")

    @Test
    fun `fees are summed exactly in decimals with two places`() {
        val sum = totalOf(listOf(fee("0.10"), fee("0.20")), Json.obj())
        sum?.path("amount")?.asText() shouldBe "0.30"
        sum?.path("currency")?.asText() shouldBe "EUR"
    }

    @Test
    fun `thousands and cents add up without rounding errors`() {
        totalOf(listOf(fee("1234.56"), fee("0.44"), fee("100")), Json.obj())?.path("amount")?.asText() shouldBe "1335.00"
    }

    @Test
    fun `fees in different currencies have no total`() {
        totalOf(listOf(fee("10"), fee("10", "BGN")), Json.obj()) shouldBe null
    }

    @Test
    fun `no fees have no total`() {
        totalOf(emptyList(), Json.obj()) shouldBe null
    }

    @Test
    fun `a missing amount counts as zero`() {
        totalOf(listOf(Json.obj("""{"currency":"EUR"}"""), fee("5")), Json.obj())?.path("amount")?.asText() shouldBe "5.00"
    }

    @Test
    fun `a date is read from ISO text or is none`() {
        dateIn(Json.obj("""{"d":"2027-02-28"}"""), "d") shouldBe LocalDate.of(2027, 2, 28)
        dateIn(Json.obj("""{"d":"2027-02-29"}"""), "d") shouldBe null
        dateIn(Json.obj("""{"d":20270228}"""), "d") shouldBe null
        dateIn(Json.obj("{}"), "d") shouldBe null
    }

    @Test
    fun `the currency follows the calendar of the fee's year`() {
        requireCurrencyOfYear(fee("1", "BGN"), LocalDate.of(2025, 12, 31), "fee", currencies)
        requireCurrencyOfYear(fee("1", "EUR"), LocalDate.of(2026, 1, 1), "fee", currencies)
        shouldThrow<ValidationFailedException> { requireCurrencyOfYear(fee("1", "BGN"), LocalDate.of(2026, 1, 1), "fee", currencies) }
            .problems() shouldBe listOf("fee.currency" to "wrong_currency")
    }

    @Test
    fun `a fee with no date or no object is not checked`() {
        requireCurrencyOfYear(fee("1", "USD"), null, "fee", currencies)
        requireCurrencyOfYear(Json.obj("{}").path("fee"), LocalDate.of(2027, 1, 1), "fee", currencies)
    }

    private val projection = mock(AccessProjection::class.java)
    private val conversion = mock(LeadConversion::class.java)
    private val rules = LeadRules(projection, conversion)
    private val caller = member("11111111-1111-1111-1111-111111111111", "partner")

    private fun draft(
        data: String,
        before: bg.taxfiller.practice.model.StoredRecord? = null,
    ) = Draft(caller, UUID.randomUUID(), before, Json.obj(data))

    private fun move(
        from: String,
        to: String,
        input: Map<String, Any?> = emptyMap(),
        data: String = """{"name":"Prospect"}""",
    ): com.fasterxml.jackson.databind.node.ObjectNode {
        val context = contextOf(caller, aRecord(from, data), input)
        return rules.moving(context, LeadKind.machine.move(from, to, context))
    }

    @Test
    fun `a lead is its own client until it is won`() {
        val draft = draft("{}")
        rules.clientIdOf(draft) shouldBe draft.id
    }

    @Test
    fun `an owner must be an active member of the firm`() {
        `when`(projection.isActiveMember(anyK(), anyK())).thenReturn(false)
        shouldThrow<ValidationFailedException> { rules.prepare(draft("""{"ownerId":"stranger"}""")) }.problems() shouldBe
            listOf("ownerId" to "not_member")
    }

    @Test
    fun `an owner who is a member is accepted and one already there is not checked again`() {
        `when`(projection.isActiveMember(anyK(), anyK())).thenReturn(true)
        rules.prepare(draft("""{"ownerId":"ana"}"""))
        `when`(projection.isActiveMember(anyK(), anyK())).thenReturn(false)
        rules.prepare(draft("""{"ownerId":"ana"}""", aRecord("new", """{"ownerId":"ana"}""")))
        rules.prepare(draft("{}"))
    }

    @Test
    fun `losing a lead needs a reason from the list`() {
        listOf("price", "competitor", "no_response", "not_a_fit", "other").forEach {
            move("new", "lost", mapOf("lostReason" to it)).path("lostReason").asText() shouldBe it
        }
        shouldThrow<ValidationFailedException> { move("new", "lost") }.problems() shouldBe listOf("lostReason" to "required")
        shouldThrow<ValidationFailedException> { move("new", "lost", mapOf("lostReason" to "boredom")) }.problems() shouldBe
            listOf("lostReason" to "invalid")
    }

    @Test
    fun `resetting a lost lead forgets the reason`() {
        move("lost", "new", data = """{"name":"P","lostReason":"price"}""").has("lostReason") shouldBe false
    }

    @Test
    fun `winning a lead stores the id of the client group it makes`() {
        UUID.fromString(move("contacted", "won").path("clientId").asText()).toString().length shouldBe 36
    }

    @Test
    fun `a won lead makes its client group once`() {
        val before = aRecord("contacted")
        val after = before.copy(status = "won", version = 2)
        rules.saved(RecordChange(caller, before, after))
        verify(conversion).convert(caller, after)
        rules.saved(RecordChange(caller, after, after.copy(version = 3)))
        verify(conversion, org.mockito.Mockito.times(1)).convert(anyK(), anyK())
    }

    @Test
    fun `a lead that is lost or only moved makes no client group`() {
        val before = aRecord("new")
        rules.saved(RecordChange(caller, before, before.copy(status = "lost")))
        rules.saved(RecordChange(caller, null, before))
        verify(conversion, never()).convert(anyK(), anyK())
    }
}
