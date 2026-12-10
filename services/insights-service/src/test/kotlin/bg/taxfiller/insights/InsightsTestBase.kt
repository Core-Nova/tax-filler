package bg.taxfiller.insights

import bg.taxfiller.insights.config.InsightsSubscriptions
import bg.taxfiller.messaging.ClientAccessChanged
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmEvents
import bg.taxfiller.messaging.JobStatusChanged
import bg.taxfiller.messaging.MemberJoined
import bg.taxfiller.messaging.PracticeEvents
import bg.taxfiller.messaging.WorkEvents
import bg.taxfiller.security.TestTokens
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.jdbc.core.simple.JdbcClient
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.transaction.support.TransactionTemplate
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/** A firm member as the tests use them: their account id and a token for their roles in [firm]. */
data class Member(
    val sub: String,
    val firm: String,
    val token: String,
)

/** A job of [clientId] moved to [to], prepared by [preparer] and reviewed by [reviewer], due [due], at [at]. */
data class JobSpec(
    val clientId: String,
    val to: String,
    val preparer: String?,
    val reviewer: String? = null,
    val due: LocalDate? = null,
    val jobId: String = someone(),
    val at: Instant = Instant.now(),
)

/** A response read once: status and body as JSON (or null). */
data class Answer(
    val status: Int,
    val body: JsonNode?,
) {
    val code: String? get() = body?.get("code")?.asText()

    fun count(path: String): Int = path.split('.').fold(body!!) { node, key -> node[key] }.asInt()
}

/**
 * Shared set-up of the insights-service tests: one application (consumers and relay off, `firm.insights` on), firm
 * members with tokens from [TestTokens], and the events of the other services delivered straight to the subscribed
 * handlers, as the consumers would. Synthetic data only: random UUIDs and codes.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, INSIGHTS_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class InsightsTestBase {
    companion object {
        @JvmStatic
        @DynamicPropertySource
        fun database(registry: DynamicPropertyRegistry) = databaseProperties(registry)

        val ZONE: ZoneId = ZoneId.of("Europe/Sofia")
    }

    @Autowired lateinit var mvc: MockMvc

    @Autowired lateinit var tokens: TestTokens

    @Autowired lateinit var json: ObjectMapper

    @Autowired lateinit var jdbc: JdbcClient

    @Autowired lateinit var tx: TransactionTemplate

    @Autowired lateinit var subscriptions: InsightsSubscriptions

    protected val today: LocalDate get() = LocalDate.now(ZONE)

    protected fun newFirm(): String = someone()

    protected fun member(
        firm: String,
        vararg roles: String,
    ): Member {
        val sub = someone()
        return Member(sub, firm, tokens.member(sub, firm, roles.toList()))
    }

    protected fun partner(firm: String) = member(firm, "partner")

    protected fun accountant(firm: String) = member(firm, "accountant")

    /** Hands [payload] to the handler subscribed to [subject], as the durable consumer would. */
    protected fun deliver(
        subject: String,
        payload: Any,
    ) {
        val bytes = json.writeValueAsBytes(payload)
        val event = Event(subject, bytes, someone(), 1)
        subscriptions.all
            .filter { it.subject == subject }
            .also { check(it.isNotEmpty()) { "no subscription for $subject" } }
            .forEach { it.handler(event) }
    }

    protected fun today(
        who: Member,
        memberId: String = who.sub,
    ): Answer {
        val response = mvc.get("/v1/today/$memberId") { header("Authorization", "Bearer ${who.token}") }.andReturn().response
        val text = response.getContentAsString(Charsets.UTF_8)
        return Answer(response.status, if (text.isBlank()) null else json.readTree(text))
    }

    /** work-service moved [JobSpec.jobId] and answers its id. */
    protected fun job(
        firm: String,
        spec: JobSpec,
    ): String {
        val event =
            JobStatusChanged(
                UUID.randomUUID(),
                spec.at,
                UUID.fromString(firm),
                null,
                UUID.fromString(spec.jobId),
                UUID.fromString(spec.clientId),
                "waiting",
                spec.to,
                listOfNotNull(spec.preparer, spec.reviewer),
                spec.preparer,
                spec.reviewer,
                spec.due,
            )
        deliver(WorkEvents.JOB_STATUS_CHANGED, event)
        return spec.jobId
    }

    /** practice-service announces that [clientId] is restricted to [members]. */
    protected fun restrict(
        firm: String,
        clientId: String,
        vararg members: String,
    ) {
        val event =
            ClientAccessChanged(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(firm),
                null,
                UUID.fromString(clientId),
                true,
                members.toList(),
            )
        deliver(PracticeEvents.CLIENT_ACCESS_CHANGED, event)
    }

    /** identity announces that [who] joined their firm. */
    protected fun joined(who: Member) {
        val event =
            MemberJoined(
                UUID.randomUUID(),
                Instant.now(),
                UUID.fromString(who.firm),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.fromString(who.sub),
                listOf("accountant"),
            )
        deliver(FirmEvents.MEMBER_JOINED, event)
    }

    /** Runs [work] in a transaction with [firm] bound for row-level security (none when null). */
    protected fun <T> inFirm(
        firm: String?,
        work: () -> T,
    ): T =
        tx.execute {
            if (firm != null) {
                jdbc
                    .sql("select set_config('app.firm_id', ?, true)")
                    .param(firm)
                    .query(String::class.java)
                    .single()
            }
            work()
        }!!
}
