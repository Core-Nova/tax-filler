package bg.taxfiller.identity

import bg.taxfiller.identity.model.FirmCaller
import bg.taxfiller.identity.model.FirmMover
import bg.taxfiller.identity.model.FirmRecordKind
import bg.taxfiller.identity.model.InviteKind
import bg.taxfiller.identity.model.MemberKind
import bg.taxfiller.records.RecordLifecycle
import bg.taxfiller.records.StateMachine
import bg.taxfiller.records.TransitionNotAllowedException
import bg.taxfiller.security.Role
import bg.taxfiller.web.ProblemException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.assertions.withClue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import java.time.Duration
import java.util.UUID

/**
 * AF52: `GET /v1/record-kinds` serves members, invites and absences as the code enforces them. Every pair of statuses is
 * tried through each kind's machines: a pair is a served transition exactly when a machine finds a move for it.
 */
class RecordKindsTest : FirmTestBase() {
    @Test
    fun `any member of the active firm reads every kind with its statuses, moves and automatic moves`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val answer = body(mvc.get("/v1/record-kinds") { with(member(owner.id, firm, "read-only")) }.andExpect { status { isOk() } })
        val kinds = answer["kinds"]
        kinds.map { it["type"].asText() } shouldContainExactly listOf("member", "invite", "absence")
        val invite = kinds.first { it["type"].asText() == "invite" }
        invite["initialStatus"].asText() shouldBe "open"
        invite["statuses"].map { it["key"].asText() } shouldContainExactly listOf("open", "expired", "accepted", "cancelled")
        invite["statuses"].map { it["terminal"].asBoolean() } shouldContainExactly listOf(false, false, true, true)
        val cancel = invite["transitions"].first { it["key"].asText() == "cancel" }
        cancel["permission"].asText() shouldBe "firm.members.manage"
        cancel.has("automatic") shouldBe false
        invite["transitions"].first { it["key"].asText() == "withdraw" }["automatic"].asText() shouldBe "user.deleted"
        val member = kinds.first { it["type"].asText() == "member" }
        member["transitions"].first { it["key"].asText() == "deactivate" }["input"].map { it.asText() } shouldContainExactly
            listOf("handoverTo")
        kinds.first { it["type"].asText() == "absence" }["statuses"].single()["terminal"].asBoolean() shouldBe true
    }

    @Test
    fun `a person without an active firm finds no firm`() {
        val (id, _) = createUser()
        mvc.get("/v1/record-kinds") { with(self(id)) }.andExpect { status { isNotFound() } }
        mvc.get("/v1/record-kinds").andExpect { status { isUnauthorized() } }
    }

    @Test
    fun `the served transitions are exactly the moves the machines allow`() {
        for (kind in FirmRecordKind.ALL) {
            val served =
                kind
                    .lifecycle()
                    .transitions
                    .flatMap { t -> t.from.map { it to t.to } }
                    .toSet()
            withClue(kind.type) { served shouldContainExactlyInAnyOrder enforcedPairs(kind) }
        }
    }

    @Test
    fun `every status is reached from the initial one by a served move`() {
        for (kind in FirmRecordKind.ALL) {
            val life = kind.lifecycle()
            withClue(kind.type) { reachable(life) shouldContainExactlyInAnyOrder life.statuses.map { it.key } }
        }
    }

    @Test
    fun `a member never makes the service's moves`() {
        val caller = FirmMover(FirmCaller(UUID.randomUUID(), UUID.randomUUID(), setOf("partner")))
        MemberKind.automatic.actions(MemberKind.INACTIVE, caller) { true } shouldBe emptyList()
        shouldThrow<ProblemException> { MemberKind.automatic.move(MemberKind.INACTIVE, MemberKind.ACTIVE, caller) }.code shouldBe
            "permission_missing"
        shouldThrow<TransitionNotAllowedException> { InviteKind.machine.move(InviteKind.EXPIRED, InviteKind.CANCELLED, caller) }
    }

    @Test
    fun `an expired invitation is not cancelled any more and stays expired`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val sent = body(invite(owner.id, firm, newEmail(), "assistant").andExpect { status { isCreated() } })
        clock.advance(Duration.ofDays(props.firms.invitationDays + 1))
        mvc
            .delete("/v1/invites/${sent["id"].asText()}") { with(member(owner.id, firm, "partner")) }
            .andExpect { status { isNoContent() } }
        val listed = body(mvc.get("/v1/invites") { with(member(owner.id, firm, "partner")) }.andExpect { status { isOk() } })["items"]
        val expired = listed.single { it["id"].asText() == sent["id"].asText() }
        expired["status"]["key"].asText() shouldBe "expired"
        expired["actions"].size() shouldBe 0
    }

    private fun enforcedPairs(kind: FirmRecordKind): Set<Pair<String, String>> {
        val machines = listOf(kind.machine) + kind.otherMoves
        val statuses = kind.machine.statuses
        return statuses
            .flatMap { from -> statuses.map { from to it } }
            .filter { (from, to) -> machines.any { allows(it, from, to) } }
            .toSet()
    }

    private fun allows(
        machine: StateMachine<FirmMover>,
        from: String,
        to: String,
    ): Boolean =
        try {
            machine.move(from, to, FirmMover.SYSTEM).to == to
        } catch (_: TransitionNotAllowedException) {
            false
        }

    private fun reachable(life: RecordLifecycle): Set<String> {
        val seen = mutableSetOf(life.initialStatus)
        var grew = true
        while (grew) {
            val next = life.transitions.filter { t -> t.from.any { it in seen } }.map { it.to }
            grew = seen.addAll(next)
        }
        return seen
    }
}
