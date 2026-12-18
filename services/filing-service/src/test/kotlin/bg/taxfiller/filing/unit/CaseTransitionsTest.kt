package bg.taxfiller.filing.unit

import bg.taxfiller.filing.model.CaseResources
import bg.taxfiller.filing.model.CaseStatus
import bg.taxfiller.filing.model.CaseTransitions
import bg.taxfiller.filing.model.ReadOnlyCallers
import bg.taxfiller.security.BreakGlassClaim
import bg.taxfiller.security.Scopes
import bg.taxfiller.security.authz.Permission
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

/** The status machine's tables as data: what is allowed, what the endpoint offers, what a change drops, what locks. */
class CaseTransitionsTest {
    private val all = CaseStatus.entries

    @Test
    fun `every status has a row in the whole machine`() {
        CaseTransitions.ALLOWED.keys shouldContainExactlyInAnyOrder all
    }

    @Test
    fun `closed and abandoned are final`() {
        all.forEach {
            CaseTransitions.isAllowed(CaseStatus.CLOSED, it) shouldBe false
            CaseTransitions.isAllowed(CaseStatus.ABANDONED, it) shouldBe false
        }
    }

    @Test
    fun `the endpoint offers a subset of the machine`() {
        CaseTransitions.VIA_ENDPOINT.forEach { (from, targets) ->
            targets.forEach { CaseTransitions.isAllowed(from, it) shouldBe true }
        }
    }

    @Test
    fun `a status never moves to itself`() {
        all.forEach {
            CaseTransitions.isAllowed(it, it) shouldBe false
            CaseTransitions.isViaEndpoint(it, it) shouldBe false
        }
    }

    @Test
    fun `a filed return cannot be reopened through the endpoint`() {
        all.forEach { CaseTransitions.isViaEndpoint(CaseStatus.FILED, it) shouldBe false }
        CaseTransitions.isAllowed(CaseStatus.FILED, CaseStatus.IN_PROGRESS) shouldBe false
    }

    @Test
    fun `filing is not reachable through the endpoint but only prepared or approved reach filed`() {
        all.forEach { CaseTransitions.isViaEndpoint(it, CaseStatus.FILING) shouldBe false }
        all.filter { CaseTransitions.isViaEndpoint(it, CaseStatus.FILED) } shouldContainExactlyInAnyOrder
            listOf(CaseStatus.PREPARED, CaseStatus.APPROVED)
    }

    @Test
    fun `each status a data change drops can go back to in progress`() {
        CaseTransitions.DROPS_ON_CHANGE shouldContainExactlyInAnyOrder
            listOf(
                CaseStatus.READY_FOR_REVIEW,
                CaseStatus.PREPARED,
                CaseStatus.AWAITING_CLIENT_APPROVAL,
                CaseStatus.APPROVED,
            )
        CaseTransitions.DROPS_ON_CHANGE.forEach { CaseTransitions.isAllowed(it, CaseStatus.IN_PROGRESS) shouldBe true }
    }

    @Test
    fun `no frozen status is dropped by a change`() {
        all.filter { !it.dataEditable }.forEach { (it in CaseTransitions.DROPS_ON_CHANGE) shouldBe false }
    }

    @Test
    fun `the client alone sends a return back and it takes a note`() {
        CaseTransitions.isSendBack(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.IN_PROGRESS) shouldBe true
        CaseTransitions.isSendBack(CaseStatus.APPROVED, CaseStatus.IN_PROGRESS) shouldBe false
        CaseTransitions.isSendBack(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.APPROVED) shouldBe false
        CaseTransitions.permissionFor(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.IN_PROGRESS) shouldBe Permission.FILING_APPROVE
    }

    @Test
    fun `permissions on top of case write by target`() {
        CaseTransitions.permissionFor(CaseStatus.READY_FOR_REVIEW, CaseStatus.AWAITING_CLIENT_APPROVAL) shouldBe Permission.FILING_PREPARE
        CaseTransitions.permissionFor(CaseStatus.AWAITING_CLIENT_APPROVAL, CaseStatus.APPROVED) shouldBe Permission.FILING_APPROVE
        CaseTransitions.permissionFor(CaseStatus.IN_PROGRESS, CaseStatus.ABANDONED) shouldBe Permission.CASE_MANAGE
        CaseTransitions.permissionFor(CaseStatus.PREPARED, CaseStatus.FILED) shouldBe Permission.FILING_SUBMIT
        CaseTransitions.permissionFor(CaseStatus.IN_PROGRESS, CaseStatus.READY_FOR_REVIEW) shouldBe null
        CaseTransitions.permissionFor(CaseStatus.PREPARED, CaseStatus.IN_PROGRESS) shouldBe null
    }

    @Test
    fun `wire values round trip and unknown ones are null`() {
        all.forEach { CaseStatus.fromWire(it.wire) shouldBe it }
        CaseStatus.fromWire("nonsense") shouldBe null
        CaseStatus.fromWire(null) shouldBe null
    }

    @Test
    fun `data is editable until filing starts`() {
        all.filter { !it.dataEditable } shouldContainExactlyInAnyOrder
            listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED, CaseStatus.ABANDONED)
    }

    @Test
    fun `the data lock covers filing, filed and closed`() {
        CaseResources.LOCKED shouldContainExactlyInAnyOrder listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED)
        // awaiting approval and approved are not locked: a write there sends the case back (PV11)
        (CaseStatus.APPROVED in CaseResources.LOCKED) shouldBe false
        (CaseStatus.AWAITING_CLIENT_APPROVAL in CaseResources.LOCKED) shouldBe false
    }

    @Test
    fun `only the owner or a writer tidies, never on frozen data or with break glass`() {
        val open = aCase()
        ReadOnlyCallers.mayTidy(ownerOf(open), open) shouldBe true
        ReadOnlyCallers.mayTidy(delegateOf(open), open) shouldBe true
        ReadOnlyCallers.mayTidy(delegateOf(open, setOf(Scopes.CASE_READ)), open) shouldBe false
        val breakGlass = ownerOf(open).copy(breakGlass = BreakGlassClaim("bg-1", "T-1", open.taxpayerId.toString()))
        ReadOnlyCallers.isBreakGlass(breakGlass) shouldBe true
        ReadOnlyCallers.mayTidy(breakGlass, open) shouldBe false
        val stranger = ownerOf(aCase())
        ReadOnlyCallers.mayTidy(stranger, open) shouldBe false
    }

    @Test
    fun `frozen cases are not tidied by anyone`() {
        listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED, CaseStatus.ABANDONED).forEach {
            val frozen = aCase(status = it)
            ReadOnlyCallers.isFrozen(frozen) shouldBe true
            ReadOnlyCallers.mayTidy(ownerOf(frozen), frozen) shouldBe false
        }
        ReadOnlyCallers.isFrozen(aCase(status = CaseStatus.APPROVED)) shouldBe false
    }
}

/** How a case becomes the resource the decision function reads: owner, year, data lock and tenancy. */
class CaseResourcesTest {
    @Test
    fun `a case is owned by its taxpayer and carries its year`() {
        val case = aCase(taxYear = 2025)
        val r = CaseResources.of(case)
        r.owner shouldBe case.taxpayerId.toString()
        r.taxYear shouldBe 2025
        r.id shouldBe case.id.toString()
        r.country shouldBe null
        r.workspace shouldBe null
    }

    @Test
    fun `filing, filed and closed lock a data resource but not a status resource`() {
        listOf(CaseStatus.FILING, CaseStatus.FILED, CaseStatus.CLOSED).forEach {
            CaseResources.of(aCase(status = it), CaseResources.CASE).locked shouldBe true
            CaseResources.of(aCase(status = it), CaseResources.CASE_STATUS).locked shouldBe false
        }
        CaseResources.of(aCase(status = CaseStatus.APPROVED)).locked shouldBe false
        CaseResources.of(aCase(status = CaseStatus.ABANDONED)).locked shouldBe false
    }

    @Test
    fun `tenancy adds the country and the workspace only when the flag is on`() {
        val workspace = java.util.UUID.randomUUID()
        val case = aCase().copy(workspaceId = workspace)
        CaseResources.of(case, CaseResources.CASE, FixedFlags(on = true)).workspace shouldBe workspace.toString()
        CaseResources.of(case, CaseResources.CASE, FixedFlags(on = true)).country shouldBe "BG"
        CaseResources.of(case, CaseResources.CASE, FixedFlags(on = false)).workspace shouldBe null
        CaseResources.of(case, CaseResources.CASE, FixedFlags(on = false)).country shouldBe null
    }
}
