package bg.taxfiller.identity

import bg.taxfiller.identity.event.FirmErasureReplyListener
import bg.taxfiller.identity.event.PortalAccessListener
import bg.taxfiller.identity.model.ExpectedFirmErasureServices
import bg.taxfiller.identity.service.FirmErasureProgressService
import bg.taxfiller.messaging.Event
import bg.taxfiller.messaging.FirmErasureAnswered
import bg.taxfiller.messaging.FirmErasureCompleted
import bg.taxfiller.messaging.FirmErasureEvents
import bg.taxfiller.messaging.FutureEvents
import bg.taxfiller.records.erasure.ScopeErasureService
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.context.TestPropertySource
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.time.Duration
import java.util.UUID

/** V48 (ADR 0007): asks for, confirms and cancels the deletion of a firm or client group, and answers for the other services. */
@TestPropertySource(properties = ["taxfiller.identity.flags.enabled=firm.data_erasure"])
abstract class FirmErasureTestBase : FirmTestBase() {
    @Autowired lateinit var progress: FirmErasureProgressService

    @Autowired lateinit var own: ScopeErasureService

    @Autowired lateinit var replies: FirmErasureReplyListener

    @Autowired lateinit var portal: PortalAccessListener

    @Autowired lateinit var expected: ExpectedFirmErasureServices

    protected val client: UUID = UUID.randomUUID()

    /** A partner's token in a session that just signed in ([recent]) or one that did long ago. */
    protected fun partner(
        id: UUID,
        firm: String,
        recent: Boolean = true,
        roles: List<String> = listOf("partner"),
        actor: UUID? = null,
    ): RequestPostProcessor {
        val at = if (recent) clock.instant() else clock.instant().minus(Duration.ofDays(2))
        val sid = sessionOf(id, at)
        return jwt().jwt {
            it
                .subject(id.toString())
                .claim("roles", listOf("TAX_USER", "ACCOUNTANT"))
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-bff")
                .claim("ws", firm)
                .claim("ws_roles", roles)
                .claim("sid", sid)
            if (actor != null) it.claim("act", mapOf("sub" to actor.toString()))
        }
    }

    protected fun ask(
        who: RequestPostProcessor,
        clientId: UUID? = null,
        handover: String = "received",
    ): ResultActionsDsl =
        mvc.post(PATH) {
            with(who)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(mapOf("clientId" to clientId, "handover" to handover))
        }

    protected fun asked(
        who: RequestPostProcessor,
        clientId: UUID? = null,
    ): String = body(ask(who, clientId).andExpect { status { isCreated() } })["id"].asText()

    protected fun confirm(
        who: RequestPostProcessor,
        id: String,
    ): ResultActionsDsl = mvc.post("$PATH/$id/confirmation") { with(who) }

    protected fun cancel(
        who: RequestPostProcessor,
        id: String,
    ): ResultActionsDsl = mvc.post("$PATH/$id/cancellation") { with(who) }

    protected fun ResultActionsDsl.refused(
        status: Int,
        code: String,
    ) = andExpect {
        status { isEqualTo(status) }
        jsonPath("$.code") { value(code) }
    }

    /** The staff view, which outlives the firm. */
    protected fun staff(id: String): JsonNode {
        val auth =
            jwt().jwt {
                it
                    .subject(UUID.randomUUID().toString())
                    .claim("roles", listOf("SUPPORT"))
                    .claim("amr", listOf("pwd", "otp"))
                    .claim("azp", "taxfiller-admin")
            }
        return body(mvc.get("/v1/admin/firm-erasures/$id") { with(auth) }.andExpect { status { isOk() } })
    }

    protected fun stateOf(
        id: String,
        service: String,
    ): String = staff(id)["services"].first { it["service"].asText() == service }["state"].asText()

    protected fun answer(
        id: String,
        service: String,
        vararg reasons: String,
        round: Int = staffRound(id),
    ) {
        val view = staff(id)
        val clientId = view["clientId"].takeUnless { it.isNull }?.let { UUID.fromString(it.asText()) }
        val firm = UUID.fromString(view["firmId"].asText())
        val payload =
            FirmErasureAnswered(UUID.randomUUID(), clock.instant(), firm, UUID.fromString(id), clientId, service, round, reasons.toList())
        // as a service one release ahead would send it (PV15b)
        replies.onAnswered(FutureEvents.newerEvent(FirmErasureEvents.ANSWERED, json.writeValueAsString(payload)))
    }

    protected fun staffRound(id: String): Int =
        jdbc
            .sql("select round from firm_erasure_request where id = ?::uuid")
            .param(id)
            .query(Int::class.java)
            .single()

    protected fun complete(
        id: String,
        service: String,
    ) {
        val view = staff(id)
        val clientId = view["clientId"].takeUnless { it.isNull }?.let { UUID.fromString(it.asText()) }
        val payload =
            FirmErasureCompleted(
                UUID.randomUUID(),
                clock.instant(),
                UUID.fromString(view["firmId"].asText()),
                UUID.fromString(id),
                clientId,
                service,
                mapOf("job" to 2L),
                emptyList(),
            )
        replies.onCompleted(FutureEvents.newerEvent(FirmErasureEvents.COMPLETED, json.writeValueAsString(payload)))
    }

    /** identity's own part: the job, and its confirmation as the outbox would deliver it. */
    protected fun ownPart(id: String) {
        while (own.runDue()) Unit
        jdbc
            .sql("select payload::text from outbox_event where subject = ? and payload ->> 'requestId' = ? and payload ->> 'service' = ?")
            .params(FirmErasureEvents.COMPLETED, id, ExpectedFirmErasureServices.IDENTITY)
            .query(String::class.java)
            .list()
            .forEach { replies.onCompleted(Event(FirmErasureEvents.COMPLETED, it.toByteArray(), someId(), 1)) }
    }

    protected fun someId() = UUID.randomUUID().toString()

    /** A firm with two partners; the second one's id is returned with the firm. */
    protected fun firmOfTwo(): Triple<Account, UUID, String> {
        val first = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(first)
        val (second, email) = createUser(Role.ACCOUNTANT)
        join(first, firm, second, email, "partner")
        return Triple(first, second, firm)
    }

    /** Waits the whole time, then lets every other service answer the round that is then asked. */
    protected fun waitAndAnswer(
        id: String,
        waiting: Duration,
    ) {
        // a minute more: the database keeps microseconds, the clock of the test may have finer ones
        clock.advance(waiting.plusMinutes(1))
        progress.tick()
        expected.others.forEach { answer(id, it) }
    }

    protected fun count(
        table: String,
        firm: String,
    ): Int =
        jdbc
            .sql("select count(*) from $table where firm_id = ?::uuid")
            .param(firm)
            .query(Int::class.java)
            .single()

    protected fun passes(days: Long) = clock.advance(Duration.ofDays(days).plusMinutes(1))

    private companion object {
        const val PATH = "/v1/firms/current/erasure-requests"
    }
}
