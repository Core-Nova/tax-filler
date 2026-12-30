package bg.taxfiller.accounting.client

import bg.taxfiller.accounting.config.timedRestClient
import bg.taxfiller.accounting.metrics.MicrometerAccountingMetrics
import bg.taxfiller.accounting.model.EngineRefusedException
import bg.taxfiller.accounting.model.EngineUnavailableException
import bg.taxfiller.accounting.model.ReturnBlockedException
import bg.taxfiller.accounting.model.Severity
import bg.taxfiller.accounting.model.vat.Declarant
import bg.taxfiller.accounting.model.vat.EntryFields
import bg.taxfiller.accounting.model.vat.Ledger
import bg.taxfiller.accounting.model.vat.LedgerRow
import bg.taxfiller.accounting.model.vat.OpenCredit
import bg.taxfiller.accounting.model.vat.PostingLine
import bg.taxfiller.accounting.model.vat.PostingPartner
import bg.taxfiller.accounting.model.vat.PostingRequest
import bg.taxfiller.accounting.model.vat.Registrant
import bg.taxfiller.accounting.model.vat.ReturnRequest
import bg.taxfiller.accounting.model.vat.SourceFile
import bg.taxfiller.contracts.taxengine.TaxEngineRestClient
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.micrometer.core.instrument.simple.SimpleMeterRegistry
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.Jackson2ObjectMapperBuilder
import java.math.BigDecimal
import java.time.Duration
import java.time.LocalDate
import java.time.YearMonth

/** tax-engine over HTTP: what is asked in the contract's codes, answers as decimals, and refusals told from outages. */
class HttpVatEngineTest {
    private val server = StubServer()
    private val json =
        Jackson2ObjectMapperBuilder
            .json()
            .featuresToDisable(
                SerializationFeature.WRITE_DATES_AS_TIMESTAMPS,
            ).build<ObjectMapper>()
    private val registry = SimpleMeterRegistry()

    @AfterEach
    fun stop() = server.stop()

    private fun engine(token: String? = "token-1"): HttpVatEngine {
        val client = TaxEngineRestClient(timedRestClient("http://127.0.0.1:${server.port}", Duration.ofSeconds(10), json))
        val operations = VatOperations(client, client, client, client)
        return HttpVatEngine(operations, { token }, "BG", json, MicrometerAccountingMetrics(registry))
    }

    private fun calls(
        operation: String,
        outcome: String,
    ) = registry.counter("accounting.engine.calls", "operation", operation, "outcome", outcome).count()

    private fun row(ledger: Ledger) =
        EntryFields(ledger = ledger, documentType = "01", documentNumber = "1", amounts = mapOf("11" to BigDecimal("100.00")))

    private val request =
        ReturnRequest(
            month = YearMonth.of(2026, 3),
            today = LocalDate.of(2026, 4, 10),
            registrant =
                Registrant(
                    vatNumber = "BG000000000",
                    identifier = "000000000",
                    name = "Примерна фирма",
                    address = null,
                    declarant = Declarant("Примерно Лице", null, "representative", null, null, null),
                    branches = emptyList(),
                    coefficient = BigDecimal("0.55"),
                    registrationKind = "art96",
                    registeredFrom = LocalDate.of(2020, 1, 1),
                    registeredTo = null,
                    cashAccounting = false,
                ),
            rows = listOf(LedgerRow(1, "a", row(Ledger.SALES)), LedgerRow(1, "b", row(Ledger.PURCHASES))),
            carriedCredit = BigDecimal("5.00"),
            openCredits = listOf(OpenCredit(YearMonth.of(2026, 1), BigDecimal("5.00"))),
            enteredCells = mapOf("70" to BigDecimal("1.00")),
            alreadyFiled = true,
            earlierDocuments = emptyList(),
        )

    @Test
    fun `a month is asked in the contract's codes and answered in decimals`() {
        server.answer = 200 to RETURN
        val result = engine().compute(request)
        server.path shouldBe "/v1/BG/2026/vat/returns/compute"
        server.authorization shouldBe "Bearer token-1"
        val sent = json.readTree(server.body)
        sent["period"].asText() shouldBe "2026-03"
        sent["sales"][0]["ref"].asText() shouldBe "a"
        sent["sales"][0]["amounts"]["11"].isTextual shouldBe true
        sent["purchases"].size() shouldBe 1
        sent["registrant"]["declarant"]["capacity"].asText() shouldBe "REPRESENTATIVE"
        sent["options"]["carriedCredit"].asText() shouldBe "5.00"
        sent["options"]["openCredits"][0]["period"].asText() shouldBe "2026-01"
        sent["options"]["openCredits"][0]["amount"].asText() shouldBe "5.00"
        sent["options"]["alreadyFiled"].asBoolean() shouldBe true
        nullsIn(sent) shouldBe emptyList()
        result.cells.single().amount shouldBe BigDecimal("100.00")
        result.outcome.outcome shouldBe "payment"
        result.outcome.payable shouldBe BigDecimal("20.00")
        result.outcome.openCredits shouldBe listOf(OpenCredit(YearMonth.of(2026, 3), BigDecimal("7.00")))
        val finding = result.findings.single()
        finding.severity shouldBe Severity.WARNING
        finding.ledger shouldBe "sales"
        finding.entryId shouldBe "a"
        calls("compute", "ok") shouldBe 1.0
    }

    @Test
    fun `files come back as bytes, a blocked month names only what blocks it`() {
        server.answer = 200 to
            """{"period":"2026-03","packVersion":"1","packChecksum":"c","findings":[],
            "files":[{"name":"DEKLAR.TXT","records":1,"sizeBytes":3,"sha256":"x","contentBase64":"YWJj"}]}"""
        String(
            engine()
                .files(request)
                .files
                .single()
                .content,
        ) shouldBe "abc"
        server.answer = 422 to
            """{"code":"vat_return_blocked","findings":[{"code":"row.type","severity":"BLOCKS_FILING"},{"code":"row.gap","severity":"WARNING"}]}"""
        shouldThrow<ReturnBlockedException> { engine().files(request) }.extensions["findings"] shouldBe listOf("row.type")
        calls("files", "blocked") shouldBe 1.0
    }

    @Test
    fun `another program's files are read with their month and rows`() {
        server.answer = 200 to
            """{"period":"2026-03","currency":"EUR","vatNumber":"BG000000000","registrantName":null,"declarantName":null,
            "sales":[{"number":1,"documentType":"01","documentNumber":"7","documentDate":"2026-03-02","amounts":{"11":"10.00"}}],
            "purchases":[],"vies":[],"callOff":[],"declaredCells":{"01":"10.00"},"findings":[]}"""
        val read = engine().read(2026, listOf(SourceFile("prodagbi.txt", "YWJj")))
        read.month shouldBe YearMonth.of(2026, 3)
        read.rows
            .single()
            .fields.documentDate shouldBe LocalDate.of(2026, 3, 2)
        read.declaredCells["01"] shouldBe BigDecimal("10.00")
        json.readTree(server.body)["files"][0]["name"].asText() shouldBe "prodagbi.txt"
    }

    @Test
    fun `a proposal keeps its reasons, its month and whether its rule is confirmed`() {
        server.answer = 200 to
            """{"currency":"EUR","packVersion":"1","packChecksum":"c","protocolRequired":true,"needsPerson":true,
            "personReasons":[{"key":"supply_kind","text":{"bg":"Вид","en":"Kind"}}],
            "postings":[{"ledger":"PURCHASES","period":"2026-02","rules":["r"],"reasons":[{"bg":"Защото","en":"Because"}],
            "legalRefs":["чл. 82"],"verify":true,
            "row":{"number":1,"documentType":"09","documentNumber":"1","documentDate":null,"amounts":{"10":"5.00"}}}]}"""
        val posting =
            PostingRequest(
                "INVOICE",
                "BUYER",
                "1",
                LocalDate.of(2026, 3, 1),
                partner = PostingPartner("DE"),
                lines = listOf(PostingLine(base = BigDecimal("5"))),
            )
        val proposal = engine().propose(2026, posting)
        val row = proposal.rows.single()
        row.fields.ledger shouldBe Ledger.PURCHASES
        row.month shouldBe YearMonth.of(2026, 2)
        row.verify shouldBe true
        proposal.personReasons.map { it.key } shouldContainExactly listOf("supply_kind")
    }

    @Test
    fun `a refusal keeps tax-engine's code, everything that is no answer is an outage`() {
        server.answer = 400 to """{"code":"vat_file_unknown"}"""
        val refused = shouldThrow<EngineRefusedException> { engine().read(2026, emptyList()) }
        refused.code shouldBe "vat_file_unknown"
        listOf(
            401 to """{"code":"unauthorized"}""",
            403 to """{"code":"forbidden"}""",
            400 to "not json",
            500 to "{}",
            200 to "{}",
            200 to RETURN.replace("\"100.00\"", "\"n/a\""),
            200 to RETURN.replace("WARNING", "SOMETHING_NEW"),
        ).forEach {
            server.answer = it
            shouldThrow<EngineUnavailableException> { engine().compute(request) }
        }
        shouldThrow<EngineUnavailableException> { engine(token = null).compute(request) }
        calls("compute", "unavailable") shouldBe 7.0
        calls("read", "refused") shouldBe 1.0
    }

    private companion object {
        const val TOTALS = """{"rows":1,"columns":{"11":"100.00"},"returnColumns":{}}"""
        const val TEXT = """{"bg":"Текст","en":"Text"}"""
        const val RETURN =
            """{"period":"2026-03","currency":"EUR","packVersion":"1","packChecksum":"c","blocked":false,
            "cells":[{"cell":"01","field":"f","name":$TEXT,"amount":"100.00","entered":false,"explanation":$TEXT,"parts":[],"verify":false}],
            "sales":$TOTALS,"purchases":$TOTALS,
            "vies":{"required":false,"derived":true,"rows":[],"callOff":[],"goods":"0.00","triangular":"0.00","services":"0.00","total":"0.00"},
            "result":{"outcome":"PAYMENT","toPay":"20.00","toRecover":"0.00","coveredByCredit":"0.00","payable":"20.00",
            "refundRequested":"0.00","carriedBefore":"0.00","carriedAfter":"7.00",
            "openCredits":[{"period":"2026-03","amount":"7.00"}]},
            "findings":[{"code":"row.gap","severity":"WARNING","ledger":"SALES","row":1,"rowRef":"a","column":null,"cell":null,"file":null,
            "text":$TEXT,"legalRef":null}],"verify":[],"notChecked":[]}"""
    }
}
