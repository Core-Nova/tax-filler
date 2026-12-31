package bg.taxfiller.practice.unit

import bg.taxfiller.practice.model.ContactKind
import bg.taxfiller.practice.model.EngagementKind
import bg.taxfiller.practice.model.EntityKind
import bg.taxfiller.practice.model.FactKind
import bg.taxfiller.practice.model.IntakeFormKind
import bg.taxfiller.practice.model.KepKind
import bg.taxfiller.practice.model.LeadKind
import bg.taxfiller.practice.model.PoaKind
import bg.taxfiller.practice.model.PortalAccessKind
import bg.taxfiller.practice.model.ProposalKind
import bg.taxfiller.practice.model.RecordKinds
import bg.taxfiller.practice.model.RecordTables
import bg.taxfiller.practice.model.ServiceKind
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.util.UUID

/** The state machines, locks and scoping of the practice record types. */
class KindsMachinesTest {
    @Test
    fun `an entity is dormant, closed and back`() {
        val m = EntityKind.machine
        m.targetOf("active", "dormant") shouldBe "dormant"
        m.targetOf("dormant", "reactivate") shouldBe "active"
        m.targetOf("active", "close") shouldBe "closed"
        m.targetOf("dormant", "close") shouldBe "closed"
        m.targetOf("closed", "reopen") shouldBe "active"
        m.targetOf("closed", "close") shouldBe null
        m.targetOf("active", "reactivate") shouldBe null
    }

    @Test
    fun `a contact is deactivated and activated`() {
        ContactKind.machine.targetOf("active", "deactivate") shouldBe "inactive"
        ContactKind.machine.targetOf("inactive", "activate") shouldBe "active"
        ContactKind.machine.targetOf("active", "activate") shouldBe null
    }

    @Test
    fun `a fact and an assignment have no moves`() {
        FactKind.machine.targetOf("pinned", "unpin") shouldBe null
        FactKind.readOnlyFields shouldBe setOf("pinnedBy")
    }

    @Test
    fun `a service is retired and offered again by the firm manager only`() {
        ServiceKind.machine.targetOf("live", "retire") shouldBe "retired"
        ServiceKind.machine.targetOf("retired", "offer") shouldBe "live"
        ServiceKind.writePermission shouldBe "firm.manage"
        ServiceKind.clientScoped shouldBe false
        ServiceKind.clientOf(aRecord("live")) shouldBe null
    }

    @Test
    fun `an engagement ends once with an end date`() {
        EngagementKind.machine.targetOf("active", "end") shouldBe "ended"
        EngagementKind.machine.targetOf("ended", "end") shouldBe null
        EngagementKind.machine
            .actions(
                "active",
                contextOf(member(roles = arrayOf("partner")), aRecord("active")),
            ) { true }
            .single()
            .input shouldBe
            listOf("endDate")
    }

    @Test
    fun `a proposal's own moves are withdraw, decline and reopen`() {
        val m = ProposalKind.machine
        m.targetOf("sent", "withdraw") shouldBe "withdrawn"
        m.targetOf("viewed", "withdraw") shouldBe "withdrawn"
        m.targetOf("draft", "withdraw") shouldBe null
        m.targetOf("sent", "decline") shouldBe "declined"
        listOf("declined", "withdrawn", "expired").forEach { m.targetOf(it, "reopen") shouldBe "draft" }
        m.targetOf("signed", "reopen") shouldBe null
        m.targetOf("draft", "send") shouldBe null
    }

    @Test
    fun `sending and the provider's outcomes are commands, not moves`() {
        val c = ProposalKind.commands
        c.targetOf("draft", "send") shouldBe "sent"
        c.targetOf("sent", "view") shouldBe "viewed"
        c.targetOf("viewed", "sign") shouldBe "signed"
        c.targetOf("sent", "sign") shouldBe "signed"
        c.targetOf("signed", "sign") shouldBe null
        c.targetOf("draft", "sign") shouldBe null
        c.targetOf("viewed", "expire") shouldBe "expired"
        c.targetOf("viewed", "view") shouldBe null
    }

    @Test
    fun `a proposal out for signature is locked but can still be withdrawn`() {
        listOf("sent", "viewed").forEach {
            val lock = ProposalKind.ownLock(aRecord(it))
            lock?.reason?.key shouldBe "proposal_sent"
            ProposalKind.movableWhileLocked(lock!!) shouldBe true
        }
    }

    @Test
    fun `a signed proposal never changes again`() {
        val lock = ProposalKind.ownLock(aRecord("signed"))
        lock?.reason?.key shouldBe "proposal_signed"
        ProposalKind.movableWhileLocked(lock!!) shouldBe false
    }

    @Test
    fun `a draft, declined, withdrawn or expired proposal is not locked`() {
        listOf("draft", "declined", "withdrawn", "expired").forEach { ProposalKind.ownLock(aRecord(it)) shouldBe null }
    }

    @Test
    fun `the server owns the totals and the signing facts of a proposal`() {
        ProposalKind.readOnlyFields.containsAll(setOf("total", "sentAt", "signedAt", "contentHash", "kind")) shouldBe true
    }

    @Test
    fun `a power of attorney goes through signing, registration, renewal and revocation`() {
        val m = PoaKind.machine
        m.targetOf("draft", "send") shouldBe "signing"
        m.targetOf("signing", "sign") shouldBe "signed"
        m.targetOf("signed", "register") shouldBe "active"
        m.targetOf("active", "renew") shouldBe "renewing"
        m.targetOf("renewing", "renewed") shouldBe "active"
        m.targetOf("active", "revoke") shouldBe "revoked"
        m.targetOf("revoked", "prepare") shouldBe "draft"
        m.targetOf("draft", "register") shouldBe null
        m.targetOf("draft", "revoke") shouldBe null
        listOf("signing", "signed", "active", "renewing").forEach {
            m.targetOf(it, "revoke") shouldBe "revoked"
            m.targetOf(it, "withdraw") shouldBe null
            PoaKind.clientMoves.targetOf(it, "withdraw") shouldBe "revoked"
        }
        PoaKind.clientMoves.targetOf("draft", "withdraw") shouldBe null
    }

    @Test
    fun `signing and renewing ask for the dates`() {
        val ctx = contextOf(member(roles = arrayOf("partner")), aRecord("signing"))
        PoaKind.machine
            .actions("signing", ctx) { true }
            .first { it.key == "sign" }
            .input shouldBe listOf("signedOn")
        PoaKind.machine
            .actions("renewing", ctx) { true }
            .first { it.key == "renewed" }
            .input shouldBe listOf("signedOn", "expiresOn")
        PoaKind.extraSortKeys shouldBe setOf("expiresOn")
    }

    @Test
    fun `a KEP is valid, renewal ordered and installed with a new expiry`() {
        KepKind.machine.targetOf("valid", "order") shouldBe "ordered"
        KepKind.machine.targetOf("ordered", "install") shouldBe "valid"
        KepKind.machine.targetOf("ordered", "order") shouldBe null
    }

    @Test
    fun `an intake form is sent, recalled, submitted and reopened`() {
        val m = IntakeFormKind.machine
        m.targetOf("draft", "send") shouldBe "sent"
        m.targetOf("sent", "recall") shouldBe "draft"
        m.targetOf("sent", "submit") shouldBe "submitted"
        m.targetOf("submitted", "reopen") shouldBe "sent"
        m.targetOf("draft", "submit") shouldBe null
    }

    @Test
    fun `portal access is removed and invited again`() {
        PortalAccessKind.machine.targetOf("invited", "remove") shouldBe "removed"
        PortalAccessKind.machine.targetOf("active", "remove") shouldBe "removed"
        PortalAccessKind.machine.targetOf("removed", "reinvite") shouldBe "invited"
        PortalAccessKind.machine.targetOf("removed", "remove") shouldBe null
    }

    @Test
    fun `a lead is contacted, proposed to, won or lost`() {
        val m = LeadKind.machine
        m.targetOf("new", "contact") shouldBe "contacted"
        m.targetOf("proposal_sent", "contact") shouldBe "contacted"
        m.targetOf("contacted", "contact") shouldBe null
        m.targetOf("new", "propose") shouldBe "proposal_sent"
        listOf("new", "contacted", "proposal_sent").forEach {
            m.targetOf(it, "win") shouldBe "won"
            m.targetOf(it, "lose") shouldBe "lost"
        }
    }

    @Test
    fun `a won lead no longer moves and a lost one can be reset`() {
        val m = LeadKind.machine
        listOf("contact", "propose", "win", "lose", "reset").forEach { m.targetOf("won", it) shouldBe null }
        m.targetOf("lost", "reset") shouldBe "new"
        m.targetOf("new", "reset") shouldBe null
        m.targetOf("lost", "win") shouldBe null
    }

    @Test
    fun `a lead is firm wide`() {
        LeadKind.clientScoped shouldBe false
        LeadKind.clientOf(aRecord("new")) shouldBe null
        val id = UUID.randomUUID()
        EntityKind.clientOf(aRecord("active", clientId = id)) shouldBe id
    }

    @Test
    fun `every table has one kind and an unknown type has none`() {
        listOf(
            "client",
            "entity",
            "contact",
            "fact",
            "assignment",
            "service",
            "engagement",
            "proposal",
            "poa",
            "kep",
            "intake_form",
            "lead",
            "related_person",
        ).forEach { RecordKinds.ALL.of(it)?.type shouldBe it }
        RecordKinds.ALL.of("invoice") shouldBe null
        RecordKinds.ALL.of("client")?.table shouldBe RecordTables.CLIENT_GROUP
        RecordTables.ALL.size shouldBe 14
    }
}
