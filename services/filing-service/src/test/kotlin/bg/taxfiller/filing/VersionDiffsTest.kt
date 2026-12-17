package bg.taxfiller.filing

import bg.taxfiller.filing.model.ActorRole
import bg.taxfiller.filing.model.CaseHistoryEvent
import bg.taxfiller.filing.model.ChangeType
import bg.taxfiller.filing.model.HistoryKind
import bg.taxfiller.filing.service.VersionDiffs
import bg.taxfiller.security.BreakGlassClaim
import bg.taxfiller.security.Principal
import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** PV19: answers rebuilt per version from the history, answer and form-row diffs, and the actor's role. */
class VersionDiffsTest {
    private val json = ObjectMapper()
    private val case = UUID.randomUUID()
    private var seq = 0

    private fun event(
        kind: HistoryKind,
        key: String?,
        version: Int?,
        value: Any? = null,
    ) = CaseHistoryEvent(
        id = UUID.randomUUID(),
        caseId = case,
        seq = ++seq,
        kind = kind,
        subject = key,
        actorId = case,
        caseVersion = version,
        occurredAt = Instant.EPOCH,
        old = null,
        new = value?.let { json.valueToTree(it) },
    )

    private val history =
        listOf(
            event(HistoryKind.ANSWER_SET, "Q1", 1, "a"),
            event(HistoryKind.ANSWER_SET, "Q2", 2, "x"),
            event(HistoryKind.DETAILS_CHANGED, "details", 3, mapOf("egn" to "synthetic")),
            event(HistoryKind.ANSWER_SET, "Q1", 4, "b"),
            event(HistoryKind.ANSWER_OBSOLETED, "Q2", 4),
            event(HistoryKind.COMPUTATION_STORED, null, 4, mapOf("caseVersion" to 4)),
            event(HistoryKind.ANSWER_SET, "Q3", 5, 12),
        )

    private fun texts(map: Map<String, JsonNode>) = map.mapValues { it.value.asText() }

    @Test
    fun `answers at a version replay set and obsolete entries up to it and ignore everything else`() {
        texts(VersionDiffs.answersAt(history, 0)) shouldBe emptyMap()
        texts(VersionDiffs.answersAt(history, 2)) shouldBe mapOf("Q1" to "a", "Q2" to "x")
        texts(VersionDiffs.answersAt(history, 3)) shouldBe mapOf("Q1" to "a", "Q2" to "x")
        texts(VersionDiffs.answersAt(history, 4)) shouldBe mapOf("Q1" to "b")
        texts(VersionDiffs.answersAt(history, 99)) shouldBe mapOf("Q1" to "b", "Q3" to "12")
    }

    @Test
    fun `the answer diff lists added, removed and changed keys in key order and nothing that stayed`() {
        val diff = VersionDiffs.answerDiff(VersionDiffs.answersAt(history, 2), VersionDiffs.answersAt(history, 5))
        diff.map { it.key to it.change } shouldContainExactly
            listOf("Q1" to ChangeType.CHANGED, "Q2" to ChangeType.REMOVED, "Q3" to ChangeType.ADDED)
        diff[0].before!!.asText() shouldBe "a"
        diff[0].after!!.asText() shouldBe "b"
        diff[1].after shouldBe null
        diff[2].before shouldBe null
        VersionDiffs.answerDiff(VersionDiffs.answersAt(history, 4), VersionDiffs.answersAt(history, 4)) shouldBe emptyList()
    }

    private fun result(vararg rows: Pair<String, String?>) =
        json.valueToTree<JsonNode>(
            mapOf("formRows" to rows.map { (code, value) -> mapOf("code" to code, "label" to mapOf("en" to code), "value" to value) }),
        )

    @Test
    fun `form rows compare as decimals, in the later result's order, then rows only the earlier one had`() {
        val before = result("a" to "10.0", "b" to "5.00", "gone" to "1.00")
        val after = result("new" to "2.00", "a" to "10.00", "b" to "6.00")
        val diff = VersionDiffs.formRowDiff(before, after)
        diff.map { it.code to it.change } shouldContainExactly
            listOf("new" to ChangeType.ADDED, "b" to ChangeType.CHANGED, "gone" to ChangeType.REMOVED)
        diff[1].before shouldBe "5.00"
        diff[1].after shouldBe "6.00"
        diff[0].label!!["en"].asText() shouldBe "new"
        VersionDiffs.formRowDiff(json.createObjectNode(), json.createObjectNode()) shouldBe emptyList()
    }

    @Test
    fun `the role comes from the token - owner in person, delegate, staff under break-glass, system without a request`() {
        val owner = Principal("u", null, setOf(Role.TAX_USER), emptySet(), emptySet(), null, null)
        ActorRole.of(owner) shouldBe ActorRole.OWNER
        ActorRole.of(owner.copy(actor = "a")) shouldBe ActorRole.DELEGATE
        ActorRole.of(owner.copy(actor = "s", breakGlass = BreakGlassClaim("bg", "T-1", "u"))) shouldBe ActorRole.STAFF
        ActorRole.of(null) shouldBe ActorRole.SYSTEM
        ActorRole.fromWire("delegate") shouldBe ActorRole.DELEGATE
        ActorRole.fromWire(null) shouldBe null
    }
}
