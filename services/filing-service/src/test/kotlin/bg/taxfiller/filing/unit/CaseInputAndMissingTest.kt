package bg.taxfiller.filing.unit

import bg.taxfiller.filing.client.EngineUnavailableException
import bg.taxfiller.filing.entity.TaxpayerDetailsRow
import bg.taxfiller.filing.mapper.TaxpayerDetailsMapper
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CountryRules
import bg.taxfiller.filing.model.Item
import bg.taxfiller.filing.model.StoredComputation
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.repository.ItemRepository
import bg.taxfiller.filing.repository.TaxpayerDetailsRepository
import bg.taxfiller.filing.service.CaseAccessService
import bg.taxfiller.filing.service.CaseInputBuilder
import bg.taxfiller.filing.service.ComputationService
import bg.taxfiller.filing.service.MissingService
import bg.taxfiller.filing.service.StoredDetailsCheck
import bg.taxfiller.security.authz.Permission
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.`when`
import java.time.Instant
import java.util.UUID

/** What the engine is asked (the case as input) and what is still missing (the engine's list plus the taxpayer's own details). */
class CaseInputAndMissingTest {
    private val cases = mock(CaseRepository::class.java)
    private val items = mock(ItemRepository::class.java)
    private val detailsRepo = mock(TaxpayerDetailsRepository::class.java)
    private val builder = CaseInputBuilder(cases, items, detailsRepo, OpenHealthData)
    private val case = aCase()

    @Test
    fun `the input holds the answers, one item per document and the pinned pack version`() {
        val a = UUID.randomUUID()
        val b = UUID.randomUUID()
        `when`(cases.answers(case.id)).thenReturn(mapOf("q" to "yes"))
        `when`(detailsRepo.detailValues(case.id)).thenReturn(mapOf("children.count" to "1"))
        `when`(items.forCase(case.id)).thenReturn(
            listOf(
                Item(a, "employment", "employer_name", "Synthetic Ltd", "typed"),
                Item(a, "employment", "gross", "10.00", "typed"),
                Item(a, "employment", "egn", "1234567890", "typed"),
                Item(a, "employment", "payer_iban", "XX00", "typed"),
                Item(a, "employment", "name_of_payer", "kept: only a suffix counts", "typed"),
                Item(b, "rent", "income", 5, a.toString()),
                Item(b, "rent", "note", null, a.toString()),
            ),
        )
        val input = builder.build(case.copy(packVersion = "2026.1", rulePackVersion = "2026.0"))
        input.answers shouldBe mapOf("q" to "yes")
        input.details shouldBe mapOf("children.count" to "1")
        input.packVersion shouldBe "2026.1"
        input.items.size shouldBe 2
        val employment = input.items.first { it.docType == "employment" }
        employment.source shouldBe "TYPED"
        employment.fields shouldBe mapOf("gross" to "10.00", "name_of_payer" to "kept: only a suffix counts")
        val rent = input.items.first { it.docType == "rent" }
        rent.source shouldBe "SCANNED"
        rent.fields shouldBe mapOf("income" to "5", "note" to null)
    }

    @Test
    fun `a case without a pin falls back to the pack version the engine last answered with`() {
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        `when`(items.forCase(case.id)).thenReturn(emptyList())
        `when`(detailsRepo.detailValues(case.id)).thenReturn(emptyMap())
        builder.build(case.copy(rulePackVersion = "2026.0")).packVersion shouldBe "2026.0"
        builder.build(case).packVersion shouldBe null
    }

    private val access = mock(CaseAccessService::class.java)
    private val engine = StubEngineClient()
    private val computations = mock(ComputationService::class.java)
    private val detailsMapper = mock(TaxpayerDetailsMapper::class.java)
    private val storedDetails = StoredDetailsCheck(detailsRepo, detailsMapper, mock(CountryRules::class.java))
    private val missing = MissingService(access, builder, engine, computations, storedDetails, Json.mapper)
    private val owner = ownerOf(case)

    private fun prepare(
        stored: TaxpayerDetails?,
        refund: Boolean,
        engineAnswer: String,
        status: CaseStatus = CaseStatus.IN_PROGRESS,
    ) {
        val current = case.copy(status = status.wire)
        `when`(access.authorize(case.id, owner, Permission.CASE_READ)).thenReturn(current)
        val result = Json.tree("""{"tax":{"result":"${if (refund) "-5.00" else "5.00"}"}}""")
        val computation = StoredComputation(case.id, 3, "2026.1", null, Instant.EPOCH, result)
        `when`(computations.forCase(current, "t", UUID.fromString(owner.auditActor), true)).thenReturn(computation)
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        `when`(items.forCase(case.id)).thenReturn(emptyList())
        `when`(detailsRepo.detailValues(case.id)).thenReturn(emptyMap())
        if (stored == null) {
            `when`(detailsRepo.find(case.id)).thenReturn(null)
        } else {
            val row = TaxpayerDetailsRow(case.id, null, null, null, null, null, null, null, null, emptyMap(), UUID.randomUUID())
            `when`(detailsRepo.find(case.id)).thenReturn(row)
            `when`(detailsMapper.toModel(row)).thenReturn(stored)
        }
        engine.missingAnswer = Json.tree(engineAnswer)
    }

    @Test
    fun `without any details the name, personal number and address are missing, the IBAN only for a refund`() {
        prepare(null, refund = false, engineAnswer = """{"currency":"EUR","missing":[]}""")
        missing.forCase(case.id, owner, "t").missing.map { it.key } shouldBe listOf("name", "egn", "address")
        prepare(null, refund = true, engineAnswer = """{"currency":"EUR","missing":[]}""")
        missing.forCase(case.id, owner, "t").missing.map { it.key } shouldBe listOf("name", "egn", "address", "iban")
    }

    @Test
    fun `complete details leave only the engine's own list, in its order, with the engine's currency`() {
        val full = TaxpayerDetails(firstName = "Ana", lastName = "Test", egn = "1234567890", address = "Synthetic street 1", iban = "XX00")
        prepare(
            full,
            refund = true,
            engineAnswer = """{"currency":"BGN","missing":[{"kind":"ANSWER","key":"q1","reason":{"en":"why"},"refs":["r1","r2"]}]}""",
        )
        val result = missing.forCase(case.id, owner, "t")
        result.currency shouldBe "BGN"
        result.missing.map { it.kind to it.key } shouldBe listOf("ANSWER" to "q1")
        result.missing.single().refs shouldBe listOf("r1", "r2")
    }

    @Test
    fun `a half-given name counts as missing and details texts come in both languages`() {
        prepare(
            TaxpayerDetails(firstName = "Ana", egn = "1", address = "x"),
            refund = false,
            engineAnswer = """{"missing":[]}""",
        )
        val result = missing.forCase(case.id, owner, "t")
        result.currency shouldBe "EUR"
        val name = result.missing.single()
        name.kind shouldBe "DETAIL"
        name.reason["bg"].asText() shouldBe "Въведи имената си"
        name.reason["en"].asText() shouldBe "Enter your name"
    }

    @Test
    fun `an engine that is away is a service-unavailable problem`() {
        prepare(null, refund = false, engineAnswer = "{}")
        engine.missingFailure = EngineUnavailableException()
        val e = shouldThrow<ProblemException> { missing.forCase(case.id, owner, "t") }
        e.status.value() shouldBe 503
    }
}
