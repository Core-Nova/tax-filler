package bg.taxfiller.practice

import bg.taxfiller.messaging.PracticeEvents
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.dao.DataAccessException
import java.security.MessageDigest
import java.sql.Timestamp
import java.util.HexFormat
import java.util.UUID

/**
 * A power of attorney in the client's portal (AF59, V45, flag `portal.journey`): the full text, its approval, the copy and
 * the withdrawal, and who may not do each. Made-up names, random ids.
 */
class PortalPoaTest : JourneyTestBase() {
    /** A client group with a company and a contact who may sign, and a power of attorney of it. */
    private inner class Case(
        withDetails: Boolean = true,
        extra: Map<String, Any?> = emptyMap(),
    ) {
        val firm = newFirm()
        val partner = partner(firm)
        val account = someone()
        val clientId = newClient(partner).id
        val entityId = entityOf(partner, clientId).id
        val token = tokens.member(account, firm, listOf("contact"))
        val poaId: String

        init {
            if (withDetails) putDetails(partner, details()).status shouldBe 200
            join(account, listOf("sign"))
            val body = mapOf("clientId" to clientId, "entityId" to entityId, "scope" to "tax_authority", "capabilities" to listOf("filing"))
            poaId = create("poas", partner, body + extra).also { it.status shouldBe 201 }.id
        }

        fun join(
            who: String,
            rights: List<String>,
            entities: List<String> = emptyList(),
        ): String {
            val contact = contactOf(partner, clientId)
            val body = mapOf("clientId" to clientId, "contactId" to contact.id, "rights" to rights, "entityIds" to entities)
            joinPortal(create("portal-access", partner, body), partner, who).status shouldBe 200
            return tokens.member(who, firm, listOf("contact"))
        }

        fun record() = get("poas/$poaId", partner)

        fun moveTo(
            to: String,
            input: Map<String, Any?> = emptyMap(),
        ) = move("poas/$poaId", partner, record().ifMatch(), to, input)

        fun seen(by: String = token) = portalGet("poas?client=$clientId", by).body!!["items"]

        fun approve(
            hash: String = seen().single()["contentHash"].asText(),
            by: String? = token,
        ) = portalPost("poas/$poaId/approve", by, approval(hash))

        fun withdraw(by: String? = token) = portalPost("poas/$poaId/withdraw", by, emptyMap())

        fun told(key: String) = notices(firm, key)
    }

    private fun approval(hash: String) =
        mapOf("consent" to true, "signerName" to "Example Person", "contentHash" to hash, "ipHash" to "b".repeat(64))

    private fun sha256(text: String) = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))

    @Test
    fun `the contact reads the full text in both languages, approves exactly it once and keeps a copy`() {
        val c = Case(extra = mapOf("expiresOn" to "2031-12-31"))
        c.seen().size() shouldBe 0
        c.moveTo("signing").status shouldBe 200
        val item = c.seen().single()
        val text = item["text"]
        text["governs"].asText() shouldBe "bg"
        listOf("Example Ltd", "Example Ledger OOD", "НАП", "подава декларации", "31.12.2031", "оттегли пълномощното по всяко време")
            .forEach { text["bg"].asText() shouldContain it }
        listOf("Example Ltd", "Example Ledger OOD", "NRA", "file returns", "31 December 2031", "withdraw the power of attorney at any time")
            .forEach { text["en"].asText() shouldContain it }
        text["bg"].asText() shouldContain "не е подпис"
        item["contentHash"].asText() shouldBe sha256(text["bg"].asText() + "\n\n" + text["en"].asText())
        item["canApprove"].asBoolean() shouldBe true
        item["canWithdraw"].asBoolean() shouldBe false
        portalGet("poas/${c.poaId}/copy", c.token).status shouldBe 404

        val approved = c.approve()
        approved.status shouldBe 200
        approved.body!!["status"].asText() shouldBe "signing"
        approved.body!!["approval"]["withFullText"].asBoolean() shouldBe true
        approved.body!!["approval"]["current"].asBoolean() shouldBe true
        approved.body!!["canApprove"].asBoolean() shouldBe false
        c.approve("0".repeat(64)).body!!["approval"] shouldBe c.seen().single()["approval"]
        rowsOf(c) shouldBe 1

        val copy = portalGet("poas/${c.poaId}/copy", c.token).body!!
        copy["document"].asText() shouldContain text["bg"].asText()
        copy["document"].asText() shouldContain text["en"].asText()
        copy["document"].asText() shouldContain "Example Person"
        copy["contentHash"].asText() shouldBe item["contentHash"].asText()
        copy["fileName"].asText() shouldNotContain "Example"
    }

    @Test
    fun `an approval is not a signature - the firm hears of it and records the signature itself`() {
        val c = Case()
        c.moveTo("signing")
        c.approve().status shouldBe 200
        outboxEvents(PracticeEvents.POA_SIGNED, c.clientId).size shouldBe 0
        c.record().body!!["data"]["approvedAt"].isTextual shouldBe true
        c.record().body!!["data"].has("signedOn") shouldBe false
        val told = c.told("practice.poa.approved").single()
        told["recipientIds"].map { it.asText() } shouldContainExactly listOf(c.partner.sub)
        told["recipientAudience"].asText() shouldBe "member"
        told["refs"].fieldNames().asSequence().toSet() shouldBe setOf("poaId", "clientId")
        c.told("practice.poa.approval_copy").single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(c.account)

        c.moveTo("signed").status shouldBe 200
        outboxEvents(PracticeEvents.POA_SIGNED, c.clientId).size shouldBe 1
        c.seen().single()["approval"]["current"].asBoolean() shouldBe true
    }

    @Test
    fun `a text that changed since it was read is refused`() {
        val c = Case()
        c.moveTo("signing")
        val read = c.seen().single()["contentHash"].asText()
        patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), mapOf("capabilities" to listOf("filing", "representation")))
        c.approve(read).run {
            status shouldBe 409
            code shouldBe "content_changed"
        }
        val again = c.seen().single()["contentHash"].asText()
        putDetails(c.partner, details() + mapOf("address" to "2 Example Street"), "\"1\"").status shouldBe 200
        c.approve(again).code shouldBe "content_changed"
        rowsOf(c) shouldBe 0
        c.approve().status shouldBe 200
    }

    @Test
    fun `the tick, a name and the hash are required`() {
        val c = Case()
        c.moveTo("signing")
        val hash = c.seen().single()["contentHash"].asText()
        val refused = mapOf("consent" to false, "signerName" to " ", "ipHash" to "x")
        portalPost("poas/${c.poaId}/approve", c.token, refused).body!!["errors"].map { it["field"].asText() } shouldContainExactly
            listOf("consent", "signerName", "contentHash", "ipHash")
        portalPost("poas/${c.poaId}/approve", c.token, approval(hash) + mapOf("signerName" to "A\nB")).status shouldBe 400
    }

    @Test
    fun `what was approved stays - the firm cannot edit it, the row cannot change and the power is not deleted`() {
        val c = Case()
        c.moveTo("signing")
        c.approve().status shouldBe 200
        val edit = patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), mapOf("expiresOn" to "2035-01-01"))
        edit.status shouldBe 400
        edit.body!!["errors"][0]["code"].asText() shouldBe "approved"
        patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), mapOf("documentId" to someone())).status shouldBe 200
        patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), mapOf("approvedAt" to null)).status shouldBe 200
        c.record().body!!["data"]["approvedAt"].isTextual shouldBe true

        shouldThrow<DataAccessException> {
            inFirm(c.firm) {
                jdbc.sql("update poa_approval set text_bg = 'x' where poa_id = ?").param(UUID.fromString(c.poaId)).update()
            }
        }
        val before = portalGet("poas/${c.poaId}/copy", c.token).body!!["document"].asText()
        putDetails(c.partner, details() + mapOf("name" to "Renamed Example OOD"), "\"1\"").status shouldBe 200
        portalGet("poas/${c.poaId}/copy", c.token).body!!["document"].asText() shouldBe before

        c.moveTo("revoked").status shouldBe 200
        c.moveTo("draft").status shouldBe 200
        delete("poas/${c.poaId}", c.partner, c.record().ifMatch()).body!!["reason"].asText() shouldBe "approved"
    }

    @Test
    fun `the client withdraws an approved or active power once, and the firm is told`() {
        val c = Case()
        c.moveTo("signing")
        c.withdraw().code shouldBe "transition_not_allowed"
        c.approve()
        c.moveTo("signed")
        c.moveTo("active")
        val withdrawn = c.withdraw()
        withdrawn.status shouldBe 200
        withdrawn.body!!["status"].asText() shouldBe "revoked"
        withdrawn.body!!["canWithdraw"].asBoolean() shouldBe false
        c.withdraw().body!!["withdrawnAt"] shouldBe withdrawn.body!!["withdrawnAt"]
        c.told("practice.poa.withdrawn").size shouldBe 1
        c.seen().single()["status"].asText() shouldBe "revoked"
        portalGet("poas/${c.poaId}/copy", c.token).body!!["document"].asText() shouldContain "Withdrawn"
        get("poas/${c.poaId}/history", c.partner).body!!["items"][0]["actorId"].asText() shouldBe c.account
    }

    @Test
    fun `a power prepared again after a withdrawal needs a new approval`() {
        val c = Case()
        c.moveTo("signing")
        c.approve()
        c.withdraw().status shouldBe 200
        c.moveTo("draft")
        c.seen().size() shouldBe 0
        c.moveTo("signing")
        val item = c.seen().single()
        item["approval"].isNull shouldBe true
        item["canApprove"].asBoolean() shouldBe true
        c.approve().status shouldBe 200
        rowsOf(c) shouldBe 2
    }

    @Test
    fun `the power is withdrawn also when the client group is former`() {
        val c = Case()
        c.moveTo("signing")
        c.approve()
        inFirm(c.firm) {
            jdbc.sql("update client_group set status = 'former' where id = ?").param(UUID.fromString(c.clientId)).update()
        }
        c.withdraw().body!!["status"].asText() shouldBe "revoked"
    }

    @Test
    fun `a power is sent only when its full text can be shown`() {
        val bare = Case(withDetails = false)
        bare.moveTo("signing").run {
            status shouldBe 409
            code shouldBe "firm_details_incomplete"
            body!!["missing"].map { it.asText() }.first() shouldBe "name"
        }
        val none = Case(extra = mapOf("capabilities" to emptyList<String>()))
        none.moveTo("signing").body!!["errors"][0]["field"].asText() shouldBe "capabilities"
        val c = Case()
        val member = mapOf("holderKind" to "member", "holderId" to c.partner.sub)
        patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), member).status shouldBe 200
        c.moveTo("signing").body!!["errors"][0]["field"].asText() shouldBe "holderName"
        patch("poas/${c.poaId}", c.partner, c.record().ifMatch(), mapOf("holderName" to "Example Member")).status shouldBe 200
        get("poas/${c.poaId}/text", c.partner).body!!["text"]["bg"].asText() shouldContain "Example Member"
        c.moveTo("signing").status shouldBe 200
        create(
            "poas",
            c.partner,
            mapOf("clientId" to c.clientId, "entityId" to c.entityId, "scope" to "vat", "holderName" to "Example Member"),
        ).body!!["errors"][0]["field"].asText() shouldBe "holderName"
    }

    @Test
    fun `a power approved before the full text was shown stays readable and says so`() {
        val c = Case()
        c.moveTo("signing")
        c.moveTo("signed")
        inFirm(c.firm) {
            jdbc
                .sql(
                    "insert into poa_acceptance (firm_id, poa_id, signer_id, signer_name, consent, content_hash, accepted_at) " +
                        "values (?, ?, ?, 'Example Person', true, ?, ?)",
                ).params(UUID.fromString(c.firm), UUID.fromString(c.poaId), c.account, "a".repeat(64), Timestamp.from(FIXED_INSTANT))
                .update()
        }
        val item = c.seen().single()
        item["approval"]["withFullText"].asBoolean() shouldBe false
        item["approval"]["signerName"].asText() shouldBe "Example Person"
        item["approval"]["textVersion"].isNull shouldBe true
        item["text"]["bg"].isTextual shouldBe true
        item["canWithdraw"].asBoolean() shouldBe true
        portalGet("poas/${c.poaId}/copy", c.token).status shouldBe 404
        get("poas/${c.poaId}/text", c.partner).body!!["approval"]["withFullText"].asBoolean() shouldBe false
    }

    @Test
    fun `only a contact of the client with sign approves and withdraws, and only a contact of it reads`() {
        val c = Case()
        c.moveTo("signing")
        val hash = c.seen().single()["contentHash"].asText()
        val uploader = c.join(someone(), listOf("upload"))
        val stranger = tokens.member(someone(), c.firm, listOf("contact"))
        c.seen(uploader).size() shouldBe 1
        c.approve(hash, uploader).status shouldBe 403
        c.approve(hash, stranger).status shouldBe 404
        c.approve(hash, c.partner.token).status shouldBe 403
        c.approve(hash, null).status shouldBe 401
        portalGet("poas?client=${c.clientId}", stranger).status shouldBe 404
        portalGet("poas?client=${c.clientId}", tokens.member(c.account, newFirm(), listOf("contact"))).status shouldBe 404

        c.approve(hash).status shouldBe 200
        c.withdraw(uploader).status shouldBe 403
        c.withdraw(stranger).status shouldBe 404
        c.withdraw(c.partner.token).status shouldBe 403
        portalGet("poas/${c.poaId}/copy", stranger).status shouldBe 404
        portalGet("poas/${c.poaId}/copy", c.partner.token).status shouldBe 403
        get("poas/${c.poaId}/text", Member(c.account, c.firm, c.token)).status shouldBe 403
        get("poas/${c.poaId}/text", partner(newFirm())).status shouldBe 404
    }

    @Test
    fun `a contact whose access names another entity neither sees nor decides on this one`() {
        val c = Case()
        c.moveTo("signing")
        val hash = c.seen().single()["contentHash"].asText()
        val narrowed = c.join(someone(), listOf("sign"), listOf(entityOf(c.partner, c.clientId).id))
        c.seen(narrowed).size() shouldBe 0
        c.approve(hash, narrowed).status shouldBe 404
        c.approve(hash).status shouldBe 200
        c.withdraw(narrowed).status shouldBe 404
        portalGet("poas/${c.poaId}/copy", narrowed).status shouldBe 404
    }

    private fun rowsOf(c: Case): Int =
        inFirm(c.firm) {
            jdbc
                .sql("select count(*) from poa_approval where poa_id = ?")
                .param(UUID.fromString(c.poaId))
                .query(Int::class.java)
                .single()
        }
}
