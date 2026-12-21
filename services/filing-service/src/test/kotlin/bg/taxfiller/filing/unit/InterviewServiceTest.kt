package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.AnswerInput
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.DataCategory
import bg.taxfiller.filing.model.SavedOutcome
import bg.taxfiller.filing.model.UsageMarker
import bg.taxfiller.filing.repository.CaseRepository
import bg.taxfiller.filing.service.AnswerLock
import bg.taxfiller.filing.service.InterviewService
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ProblemException
import bg.taxfiller.web.authz.PermissionGuard
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.Mockito.`when`
import java.util.UUID

/** The interview flow with a stub engine and a mocked case repository: nothing here starts Spring or a database. */
class InterviewServiceTest {
    private val cases = mock(CaseRepository::class.java)
    private val engine = StubEngineClient()
    private val usage = RecordingUsage()
    private val events = RecordingEvents()
    private val guard = mock(PermissionGuard::class.java)
    private val service = InterviewService(cases, engine, usage, events, guard, FixedFlags(), OpenHealthData, AnswerLock(FixedFlags()))
    private val case = aCase()
    private val owner = ownerOf(case)
    private val token = "synthetic-token"

    private fun step(json: String) = Json.tree(json)

    @Test
    fun `an unreadable owner id lists nothing and asks no repository`() {
        val bad = owner.copy(subject = "not-a-uuid")
        service.list(bad).shouldBeEmpty()
        verifyNoInteractions(cases)
    }

    @Test
    fun `list keeps only the cases the guard allows`() {
        val kept = aCase(taxpayerId = case.taxpayerId, taxYear = 2025)
        val hidden = aCase(taxpayerId = case.taxpayerId, taxYear = 2024)
        `when`(cases.listFor(case.taxpayerId)).thenReturn(listOf(kept, hidden))
        `when`(guard.allows(anyK(), anyK(), anyK())).thenAnswer { inv ->
            val resource = inv.arguments[2] as bg.taxfiller.security.authz.Resource
            resource.id == kept.id.toString()
        }
        service.list(owner) shouldBe listOf(kept)
    }

    @Test
    fun `a delegate's reading of the interview is recorded and the owner's tidy is allowed`() {
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":{"key":"q1"},"packVersion":"2026.1"}"""))
        val result = service.interview(case, delegateOf(case), token, null, null)
        events.reads shouldBe listOf(DataCategory.ANSWERS)
        result.case.rulePackVersion shouldBe "2026.1"
        verify(cases).setRulePackVersion(case.id, "2026.1")
    }

    @Test
    fun `a break glass read computes the step but writes nothing`() {
        `when`(cases.answers(case.id)).thenReturn(mapOf("q0" to "a"))
        engine.steps =
            mutableListOf(
                step("""{"question":null,"obsolete":["q0"],"packVersion":"9"}"""),
                step("""{"question":null,"outcome":{"key":"o","reason":"noReturn"},"packVersion":"9"}"""),
            )
        val breakGlass = owner.copy(breakGlass = bg.taxfiller.security.BreakGlassClaim("bg-1", "T-1", case.taxpayerId.toString()))
        val result = service.interview(case, breakGlass, token, null, null)
        result.answers shouldBe emptyMap()
        result.case.outcome shouldBe null
        verify(cases, never()).markAnswersObsolete(anyK(), anyK(), anyK())
        verify(cases, never()).setRulePackVersion(anyK(), anyK())
        verify(cases, never()).setOutcome(anyK(), anyK())
        // the second engine call was made without the answer the first one named obsolete
        engine.nextCalls.map { it.keys } shouldBe listOf(setOf("q0"), emptySet())
    }

    @Test
    fun `a frozen case is read but never tidied`() {
        val filed = aCase(status = CaseStatus.FILED)
        `when`(cases.answers(filed.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":null,"packVersion":"2026.1"}"""))
        service.interview(filed, ownerOf(filed), token, null, null).case.rulePackVersion shouldBe null
        verify(cases, never()).setRulePackVersion(anyK(), anyK())
    }

    @Test
    fun `obsolete answers are marked once and the engine is asked again without them`() {
        `when`(cases.answers(case.id)).thenReturn(mapOf("a" to 1, "b" to 2))
        engine.steps =
            mutableListOf(
                step("""{"question":null,"obsolete":["b"]}"""),
                step("""{"question":{"key":"a"}}"""),
            )
        val result = service.interview(case, owner, token, null, null)
        verify(cases).markAnswersObsolete(case.id, listOf("b"), UUID.fromString(owner.auditActor))
        result.answers shouldBe mapOf("a" to 1)
        result.currentValue shouldBe 1
    }

    @Test
    fun `an unpinned case is pinned to the pack version the engine answers with`() {
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":{"key":"q"},"packVersion":"2026.2"}"""))
        val result = service.interview(case, owner, token, null, null)
        result.case.packVersion shouldBe "2026.2"
        result.case.rulePackVersion shouldBe "2026.2"
    }

    @Test
    fun `the same pack version is not written again`() {
        val pinned = aCase().copy(rulePackVersion = "2026.2")
        `when`(cases.answers(pinned.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":{"key":"q"},"packVersion":"2026.2"}"""))
        service.interview(pinned, ownerOf(pinned), token, null, null)
        verify(cases, never()).setRulePackVersion(anyK(), anyK())
    }

    @Test
    fun `a step with no question saves its outcome, and without a reason saves none`() {
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.steps =
            mutableListOf(
                step("""{"question":null,"outcome":{"key":"o1","reason":"noReturn"},"outcomeQuestion":"q7","packVersion":"1"}"""),
            )
        val saved = SavedOutcome("o1", "noReturn", "q7", "1")
        service.interview(case, owner, token, null, null).case.outcome shouldBe saved
        verify(cases).setOutcome(case.id, saved)

        val noReason = mock(CaseRepository::class.java)
        `when`(noReason.answers(case.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":null,"outcome":{"key":"o1"}}"""))
        InterviewService(noReason, engine, usage, events, guard, FixedFlags(), OpenHealthData, AnswerLock(FixedFlags()))
            .interview(case, owner, token, null, null)
            .case.outcome shouldBe null
        verify(noReason, never()).setOutcome(anyK(), anyK())
    }

    @Test
    fun `a shown question that is not done clears a saved outcome, a done one keeps it`() {
        val withOutcome = case.copy(outcome = SavedOutcome("o", "handoff", null, "1"))
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        engine.steps = mutableListOf(step("""{"question":{"key":"q"},"done":true}"""))
        service.interview(withOutcome, owner, token, "q", null).case.outcome shouldBe withOutcome.outcome
        verify(cases, never()).setOutcome(anyK(), anyK())

        engine.steps = mutableListOf(step("""{"question":{"key":"q"},"done":false}"""))
        service.interview(withOutcome, owner, token, null, null).case.outcome shouldBe null
        verify(cases).setOutcome(case.id, null)
    }

    @Test
    fun `a page view carries the stored answer of each question as values`() {
        `when`(cases.answers(case.id)).thenReturn(mapOf("q1" to "yes", "q3" to 4))
        engine.steps = mutableListOf(step("""{"question":null,"page":{"questions":[{"key":"q1"},{"key":"q2"},{"key":"q3"}]}}"""))
        val page = service.interview(case, owner, token, null, "block").step["page"]
        page["values"]["q1"].asText() shouldBe "yes"
        page["values"]["q3"].asInt() shouldBe 4
        page["values"].has("q2") shouldBe false
    }

    @Test
    fun `stored answers are a pure read of the repository`() {
        `when`(cases.answers(case.id)).thenReturn(mapOf("q" to "v"))
        service.answers(case, delegateOf(case)) shouldBe mapOf("q" to "v")
        events.reads shouldBe listOf(DataCategory.ANSWERS)
        engine.nextCalls.shouldBeEmpty()
    }

    @Test
    fun `an answer the engine refuses is a 400 with its code and nothing is stored`() {
        engine.validationProblem = "invalid_choice"
        val e = shouldThrow<ProblemException> { service.answer(case, AnswerInput("q", "x", null, null), owner, token) }
        e.code shouldBe "invalid_choice"
        e.status.value() shouldBe 400
        verify(cases, never()).saveAnswer(anyK(), anyK(), anyK(), anyK(), anyK())
    }

    @Test
    fun `an answer to a changed case is 409 case_changed and announces nothing`() {
        val expected = case.version
        `when`(cases.saveAnswer(case.id, "q", "a", UUID.fromString(owner.auditActor), expected)).thenReturn(null)
        val e = shouldThrow<ConflictException> { service.answer(case, AnswerInput("q", "a", expected, null), owner, token) }
        e.code shouldBe "case_changed"
        usage.answered.shouldBeEmpty()
    }

    @Test
    fun `the first answer is announced once and the next step is returned`() {
        val actor = UUID.fromString(owner.auditActor)
        `when`(cases.saveAnswer(case.id, "q", "a", actor, null)).thenReturn(4)
        `when`(cases.claimFirst(case.id, UsageMarker.FIRST_ANSWER)).thenReturn(true)
        `when`(cases.find(case.id)).thenReturn(case.copy(version = 4))
        `when`(cases.answers(case.id)).thenReturn(mapOf("q" to "a"))
        engine.steps = mutableListOf(step("""{"question":{"key":"q2"}}"""))
        val result = service.answer(case, AnswerInput("q", "a", null, "block"), owner, token)
        usage.answered shouldBe listOf(case.id)
        result.case.version shouldBe 4
        engine.validated shouldBe listOf("q" to "a")
    }

    @Test
    fun `a later answer is not announced again and a delegate's actor id is the one stored`() {
        val delegate = delegateOf(case)
        val actor = UUID.fromString(delegate.actor!!)
        `when`(cases.saveAnswer(case.id, "q", 5, actor, null)).thenReturn(5)
        `when`(cases.claimFirst(case.id, UsageMarker.FIRST_ANSWER)).thenReturn(false)
        `when`(cases.find(case.id)).thenReturn(case)
        `when`(cases.answers(case.id)).thenReturn(emptyMap())
        service.answer(case, AnswerInput("q", 5, null, null), delegate, token)
        usage.answered.shouldBeEmpty()
        verify(cases).saveAnswer(case.id, "q", 5, actor, null)
    }
}
