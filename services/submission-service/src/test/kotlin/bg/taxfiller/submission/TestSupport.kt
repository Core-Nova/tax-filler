package bg.taxfiller.submission

import bg.taxfiller.security.TestTokens
import bg.taxfiller.security.TokenVerifier
import bg.taxfiller.submission.client.FilingCaseNotFoundException
import bg.taxfiller.submission.client.FilingClient
import bg.taxfiller.submission.client.FilingUnavailableException
import bg.taxfiller.submission.model.ChildrenDeclaration
import bg.taxfiller.submission.model.DeclaredChild
import bg.taxfiller.submission.model.DeclaredDecision
import bg.taxfiller.submission.model.DeclaredHome
import bg.taxfiller.submission.model.DeclaredPerson
import bg.taxfiller.submission.model.DeclaredSpouse
import bg.taxfiller.submission.model.FilingCase
import bg.taxfiller.submission.model.FilingComputation
import bg.taxfiller.submission.model.Preparation
import bg.taxfiller.submission.model.ReliefParties
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Primary
import java.sql.DriverManager
import java.time.Instant
import java.util.Base64
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** Throwaway schema in the PostgreSQL started by `pnpm infra:up` (no Docker on the Windows side). */
object SubmissionTestDatabase {
    private const val BASE = "jdbc:postgresql://localhost:5432/submission"
    private const val USER = "submission_svc"
    private const val PASSWORD = "dev-service"
    val schema: String = "test_" + System.nanoTime().toString(36)
    val url: String by lazy {
        DriverManager.getConnection(BASE, USER, PASSWORD).use { c -> c.createStatement().use { it.execute("create schema \"$schema\"") } }
        Runtime.getRuntime().addShutdownHook(
            Thread {
                runCatching {
                    DriverManager.getConnection(BASE, USER, PASSWORD).use { c ->
                        c.createStatement().use { it.execute("drop schema if exists \"$schema\" cascade") }
                    }
                }
            },
        )
        "$BASE?currentSchema=$schema"
    }
}

/** Synthetic computations: no real people, no real amounts. */
object SampleData {
    /** A recognisable value and label that must never appear in a log. */
    const val SECRET_VALUE = "7391.42"
    const val SECRET_LABEL = "Тайна сума"

    private val json = ObjectMapper()

    fun row(
        code: String,
        bg: String,
        en: String,
        value: String,
    ): String = """{"code":"$code","label":{"bg":"$bg","en":"$en"},"value":"$value","refs":["income:inc-1"]}"""

    /** [extraRows] more rows of appendix 3, to push the form onto several pages. */
    fun computation(
        extraRows: Int = 0,
        issues: String = "[]",
        verify: String = "[]",
        selfInsured: Boolean = false,
        /** Raw JSON for `attachments`, `reliefs` and `appendices` (default `["1","3"]`), and `rows`: more form rows, comma-separated. */
        extra: Map<String, String> = emptyMap(),
    ): JsonNode {
        val rows =
            mutableListOf(
                row("main.IV.total_base", "Обща годишна данъчна основа", "Total annual tax base", "12345.50"),
                row("main.IV.tax_due", "Дължим данък", "Tax due", SECRET_VALUE),
                row("main.IV.to_refund", "$SECRET_LABEL за възстановяване", "Amount to refund", "412.50"),
                row("app1.employer[1].taxable_income", "Облагаем доход от работодател 1", "Taxable income, employer 1", "18000.00"),
                row("app1.total.taxable_income", "Общо по приложение 1", "Appendix 1 total", "-1234567.89"),
            )
        for (i in 1..extraRows) rows += row("app3.income[$i].gross", "Приход от свободна професия $i", "Freelance income $i", "$i.00")
        extra["rows"]?.let { rows += it }
        return json.readTree(
            """{"taxYear":2026,"currency":"EUR","packVersion":"2026.0.4","formRows":[${rows.joinToString(",")}],
               "appendices":${extra["appendices"] ?: """["1","3"]"""},"partI":{"selfInsured":$selfInsured},"attachments":${extra["attachments"] ?: "[]"},"reliefs":${extra["reliefs"] ?: "[]"},
               "issues":$issues,"verify":$verify}""",
        )
    }

    /** Synthetic people of the declarations of forms 2005 and 2006: obviously fake names, numbers no person can have. */
    val declarant = DeclaredPerson("Тест", "Примеров", "Образцов", "0000000011", "EGN")
    val firstChild = DeclaredPerson("Дете", "Тестово", "Образцово", "0000000022", "EGN")
    val secondChild = DeclaredPerson("Детенце", "Тестово", "Образцово", "0000000033", "EGN")
    val otherParent = DeclaredPerson("Друга", "Примерна", "Образцова", "0000000044", "EGN")

    private fun shown(
        masked: Boolean,
        p: DeclaredPerson,
    ) = if (masked) p.copy(personalId = "******" + p.personalId!!.takeLast(4)) else p

    fun declaration(
        caseVersion: Int = 3,
        masked: Boolean = false,
    ): ChildrenDeclaration =
        ChildrenDeclaration(
            caseVersion = caseVersion,
            whole = !masked,
            declarant = shown(masked, declarant),
            taxResidence = "BG",
            children =
                listOf(
                    DeclaredChild(shown(masked, firstChild), "2018-03-04", "BG", "parent", true, false, null, shown(masked, otherParent)),
                    DeclaredChild(
                        shown(masked, secondChild),
                        "2020-07-08",
                        "EU_EEA",
                        "parent",
                        true,
                        true,
                        DeclaredDecision("ТЕЛК-0042", "2024-02-01", null),
                        shown(masked, otherParent),
                    ),
                ),
        )

    /** A synthetic ЕГН with a valid check digit (born 15.01.1990); it is made up, not a person's number. */
    const val SPOUSE_EGN = "9001150001"
    val spouse = DeclaredSpouse("Мария", "Тестова", "Примерова", SPOUSE_EGN, "both")
    val home = DeclaredHome("Тестова област", "Тестова община", "Тестоград", "9999", "ул. Пробна 7")

    /** Appendix 10 with the young-family and the home repair relief claimed: what makes the parties blocks print. */
    fun appendix10(attachments: String = "[]"): JsonNode =
        computation(
            extra =
                mapOf(
                    "appendices" to """["1","3","10"]""",
                    "attachments" to attachments,
                    "rows" to
                        listOf(
                            row(
                                "app10.mortgage_interest.allowed",
                                "Част V, т. 8: облекчение за млади семейства",
                                "Part V item 8",
                                "1500.00",
                            ),
                            row("app10.home_repair.allowed", "Част VIII, т. 9: облекчение за ремонт", "Part VIII item 9", "3000.00"),
                        ).joinToString(","),
                    "reliefs" to
                        """[{"key":"mortgage_interest","claimed":"1500.00","allowed":"1500.00"},""" +
                        """{"key":"home_repair","claimed":"3000.00","allowed":"3000.00"}]""",
                ),
        )

    fun parties(
        caseVersion: Int = 3,
        masked: Boolean = false,
    ): ReliefParties =
        ReliefParties(
            caseVersion = caseVersion,
            spouse = if (masked) spouse.copy(personalId = "******" + SPOUSE_EGN.takeLast(4)) else spouse,
            home = home,
        )

    fun attachment(
        id: String,
        row: String,
    ) = """{"id":"$id","partIIIRow":"$row","title":{"bg":"Образец $id","en":"Form $id"}}"""

    fun preparation(
        computation: JsonNode = computation(),
        currency: String = "EUR",
        taxYear: Int = 2026,
        createdAt: Instant = Instant.parse("2026-11-17T06:30:00Z"),
    ): Preparation {
        val snapshot = json.createObjectNode().put("taxYear", taxYear).put("currency", currency)
        snapshot.set<JsonNode>("computation", computation)
        return Preparation(
            id = UUID.fromString("00000000-0000-4000-8000-000000000001"),
            caseId = UUID.fromString("00000000-0000-4000-8000-000000000002"),
            caseVersion = 3,
            taxYear = taxYear,
            currency = currency,
            rulePackVersion = "2026.0.4",
            taxpayerSub = UUID.fromString("00000000-0000-4000-8000-000000000003"),
            preparedBy = UUID.fromString("00000000-0000-4000-8000-000000000003"),
            createdAt = createdAt,
            snapshot = snapshot,
            snapshotSha256 = "0".repeat(64),
        )
    }
}

/**
 * Stands in for filing-service the way it behaves for the caller: a case is visible only to its owner
 * (the token `sub`), which is how filing authorizes. Records the tokens it was called with.
 */
class FakeFilingClient : FilingClient {
    class CaseState(
        val owner: String,
        var version: Int = 3,
        var taxYear: Int = 2026,
        var currency: String = "EUR",
        var missing: Int = 0,
        var computation: JsonNode = SampleData.computation(),
        /** What `GET /cases/{id}/details/children` answers; null: no children data (an empty declaration). */
        var declaration: ChildrenDeclaration? = null,
    ) {
        /** What the details answer for Appendix 10 (the spouse and the repaired home); null: nothing stored. */
        var parties: ReliefParties? = null

        /** True: answer the case without `taxpayerId`, as a filing-service from before PV06 did. */
        var anonymous: Boolean = false

        /** True: the case is a corrective return (PV20). */
        var corrective: Boolean = false
    }

    private val json = ObjectMapper()
    val cases = ConcurrentHashMap<UUID, CaseState>()
    val tokensSeen = CopyOnWriteArrayList<String>()
    val declarationCalls = CopyOnWriteArrayList<UUID>()
    val partiesCalls = CopyOnWriteArrayList<UUID>()

    @Volatile var down = false

    fun add(
        owner: String,
        configure: CaseState.() -> Unit = {},
    ): UUID {
        val id = UUID.randomUUID()
        cases[id] = CaseState(owner).apply(configure)
        return id
    }

    fun reset() {
        cases.clear()
        tokensSeen.clear()
        declarationCalls.clear()
        partiesCalls.clear()
        down = false
    }

    override fun case(
        caseId: UUID,
        bearerToken: String,
    ): FilingCase {
        val state = visible(caseId, bearerToken)
        val owner = if (state.anonymous) null else UUID.fromString(state.owner)
        return FilingCase(caseId, state.taxYear, state.currency, "in_progress", state.version, owner, state.corrective)
    }

    override fun missingCount(
        caseId: UUID,
        bearerToken: String,
    ): Int = visible(caseId, bearerToken).missing

    override fun computation(
        caseId: UUID,
        bearerToken: String,
    ): FilingComputation {
        val state = visible(caseId, bearerToken)
        return FilingComputation(state.version, "2026.0.4", "2026-11-17T06:00:00Z", state.computation)
    }

    override fun childrenDeclaration(
        caseId: UUID,
        bearerToken: String,
    ): ChildrenDeclaration {
        declarationCalls += caseId
        val state = visible(caseId, bearerToken)
        return state.declaration ?: ChildrenDeclaration(state.version, true, SampleData.declarant, "BG", emptyList())
    }

    override fun reliefParties(
        caseId: UUID,
        bearerToken: String,
    ): ReliefParties {
        partiesCalls += caseId
        val state = visible(caseId, bearerToken)
        return state.parties ?: ReliefParties(state.version, null, null)
    }

    private fun visible(
        caseId: UUID,
        bearerToken: String,
    ): CaseState {
        tokensSeen += bearerToken
        if (down) throw FilingUnavailableException()
        val state = cases[caseId] ?: throw FilingCaseNotFoundException()
        if (subjectOf(bearerToken) != state.owner) throw FilingCaseNotFoundException()
        return state
    }

    private fun subjectOf(token: String): String = json.readTree(Base64.getUrlDecoder().decode(token.split('.')[1]))["sub"].asText()
}

@TestConfiguration
class SubmissionTestBeans {
    @Bean
    fun testTokens() = TestTokens()

    @Bean
    fun tokenVerifier(tokens: TestTokens): TokenVerifier = tokens.verifier()

    @Bean
    @Primary
    fun fakeFiling(): FakeFilingClient = FakeFilingClient()
}
