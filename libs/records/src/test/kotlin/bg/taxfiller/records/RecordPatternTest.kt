package bg.taxfiller.records

import bg.taxfiller.web.Problem
import bg.taxfiller.web.ProblemException
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.util.UUID

/** A job's review, as work-service will define it: the reviewer must not be the preparer. */
private data class Review(
    val preparer: String,
    val caller: String,
)

private val jobs =
    StateMachine<Review>(
        "job",
        mapOf("draft" to Tone.NEUTRAL, "review" to Tone.INFO, "approved" to Tone.SUCCESS),
        listOf(
            Transition("toreview", setOf("draft"), "review", "job.write"),
            Transition("approve", setOf("review"), "approved", "job.review", guard = {
                if (it.caller ==
                    it.preparer
                ) {
                    "reviewer_must_differ"
                } else {
                    null
                }
            }),
            Transition("sendback", setOf("review"), "draft", "job.review", input = listOf("comment")),
        ),
    )

class RecordPatternTest {
    private val json = ObjectMapper().registerKotlinModule().registerModule(JavaTimeModule())

    @Test
    fun `actions list the moves this caller may make now, guards and permissions included`() {
        val reviewer = Review(preparer = "m-1", caller = "m-2")
        jobs.actions("review", reviewer) { true }.map { it.key } shouldContainExactly listOf("approve", "sendback")
        jobs.actions("review", reviewer.copy(caller = "m-1")) { true }.map { it.key } shouldContainExactly listOf("sendback")
        jobs.actions("review", reviewer) { it == "job.write" }.shouldContainExactly(emptyList())
        jobs.actions("review", reviewer) { true }.last() shouldBe
            RecordAction("sendback", ActionKind.TRANSITION, "draft", listOf("comment"))
    }

    @Test
    fun `an action key names the move from the current status, guards aside`() {
        jobs.targetOf("review", "approve") shouldBe "approved"
        jobs.targetOf("draft", "approve") shouldBe null
        jobs.targetOf("review", "nothing") shouldBe null
    }

    @Test
    fun `a move that does not exist is 409, a guard refusal is 403 with its code`() {
        val notAllowed = shouldThrow<TransitionNotAllowedException> { jobs.move("draft", "approved", Review("m-1", "m-2")) }
        notAllowed.code shouldBe "transition_not_allowed"
        val refused = shouldThrow<ProblemException> { jobs.move("review", "approved", Review("m-1", "m-1")) }
        refused.code shouldBe "reviewer_must_differ"
        refused.status.value() shouldBe 403
        jobs.move("review", "approved", Review("m-1", "m-2")).permission shouldBe "job.review"
    }

    @Test
    fun `a state machine refuses a status without a tone`() {
        shouldThrow<IllegalArgumentException> {
            StateMachine<Unit>("x", mapOf("a" to Tone.INFO), listOf(Transition("go", setOf("a"), "b", "job.write")))
        }
    }

    @Test
    fun `merge patch follows RFC 7396 and names the changed fields only`() {
        val target = json.readTree("""{"title":"Goodbye!","author":{"givenName":"Jane","familyName":"Doe"},"tags":["a","b"]}""")
        val patch = json.readTree("""{"title":"Hello!","phoneNumber":"+00-000","author":{"familyName":null},"tags":["c"]}""")
        val result = MergePatch.apply(target, patch)
        result shouldBe json.readTree("""{"title":"Hello!","author":{"givenName":"Jane"},"tags":["c"],"phoneNumber":"+00-000"}""")
        MergePatch.changedFields(target, result) shouldContainExactly listOf("author", "phoneNumber", "tags", "title")
        MergePatch.apply(target, json.readTree("null")).isNull shouldBe true
    }

    @Test
    fun `If-Match carries the quoted version, a stale one is 409 with the current version`() {
        IfMatch.version("\"7\"") shouldBe 7
        IfMatch.version("W/\"12\"") shouldBe 12
        IfMatch.etag(7) shouldBe "\"7\""
        for (bad in listOf(null, "7", "\"0\"", "\"x\"", "*")) shouldThrow<PreconditionRequiredException> { IfMatch.version(bad) }
        val stale = shouldThrow<RecordChangedException> { IfMatch.require("\"6\"", current = 7) }
        stale.extensions shouldBe mapOf("currentVersion" to 7)
        shouldThrow<RecordLockedException> { requireUnlocked(RecordLock(LockReason.JOB_FILED)) }.extensions shouldBe
            mapOf("lockReason" to "job_filed")
    }

    @Test
    fun `the envelope and the 409 body are written in the contract's shape`() {
        val envelope =
            RecordEnvelope(
                id = UUID(0, 1),
                type = "job",
                version = 3,
                firmId = UUID(0, 2),
                data = mapOf("title" to "Annual return"),
                status = jobs.status("review"),
                actions = listOf(RecordAction("approve", ActionKind.TRANSITION, "approved")),
                lock = null,
            )
        val text = json.writeValueAsString(envelope)
        text shouldContain "\"status\":{\"key\":\"review\",\"tone\":\"info\"}"
        text shouldContain "\"lock\":null"
        text shouldContain "\"actions\":[{\"key\":\"approve\",\"kind\":\"transition\",\"to\":\"approved\"}]"
        text shouldNotContain "links"
        val problem = Problem("t", "Changed", 409, "record_changed", extensions = mapOf("currentVersion" to 4))
        val body = json.writeValueAsString(problem)
        body shouldContain "\"currentVersion\":4"
        body shouldNotContain "extensions"
    }

    @Test
    fun `the lifecycle is the machine itself, initial status first and terminal where no move leaves`() {
        val life = invoices.lifecycle("draft")
        life.statuses.map { it.key } shouldContainExactly listOf("draft", "issued", "paid")
        life.statuses.map { it.terminal } shouldContainExactly listOf(false, false, true)
        life.transitions.map { it.key to it.automatic } shouldContainExactly listOf("issue" to null, "pay" to "payment.recorded")
        json.writeValueAsString(life.transitions.first()) shouldNotContain "automatic"
        shouldThrow<IllegalArgumentException> { invoices.lifecycle("nothing") }
    }

    @Test
    fun `an automatic move is made by the system only, never offered to a member and refused with permission_missing`() {
        invoices.actions("issued", Review("m-1", "m-1")) { true } shouldBe emptyList()
        invoices.actions("issued", Review("m-1", SYSTEM)) { true }.map { it.key } shouldContainExactly listOf("pay")
        shouldThrow<ProblemException> { invoices.move("issued", "paid", Review("m-1", "m-1")) }.code shouldBe "permission_missing"
        invoices.move("issued", "paid", Review("m-1", SYSTEM)).key shouldBe "pay"
        shouldThrow<IllegalArgumentException> {
            StateMachine<Review>("x", mapOf("a" to Tone.INFO), listOf(Transition("go", setOf("a"), "a", "p", automatic = "sweep")))
        }
    }
}

private const val SYSTEM = "system"

private val invoices =
    StateMachine<Review>(
        "invoice",
        mapOf("draft" to Tone.NEUTRAL, "issued" to Tone.INFO, "paid" to Tone.SUCCESS),
        listOf(
            Transition("issue", setOf("draft"), "issued", "invoice.issue"),
            Transition("pay", setOf("issued"), "paid", "invoice.issue", automatic = "payment.recorded"),
        ),
        isSystem = { it.caller == SYSTEM },
    )
