package bg.taxfiller.practice

import bg.taxfiller.practice.service.AuthoritySweepService
import bg.taxfiller.security.Scopes
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.get
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

/**
 * AF33: the register's holder, capabilities, issuer and serial; "who may file for an entity" (flag `firm.authorities`,
 * on here); the daily expiry sweep (thresholds 30, 7 and expired, idempotent, recipients). Made-up names only.
 */
class AuthoritiesTest : PracticeTestBase() {
    @Autowired lateinit var sweep: AuthoritySweepService

    private fun today(): LocalDate = LocalDate.now(ZoneId.of("Europe/Sofia"))

    private class Setup(
        val firm: String,
        val partner: Member,
        val lead: Member,
        val clientId: String,
        val entityId: String,
    )

    private fun setup(): Setup {
        val firm = newFirm()
        val partner = partner(firm)
        val lead = accountant(firm)
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        create("assignments", partner, mapOf("clientId" to client.id, "leadId" to lead.sub)).status shouldBe 201
        return Setup(firm, partner, lead, client.id, entity.id)
    }

    /** A power of attorney moved to `active` (registered), expiring [days] from today. */
    private fun activePoa(
        s: Setup,
        extra: Map<String, Any?>,
        days: Long? = 365,
    ): Answer {
        val body =
            mapOf("clientId" to s.clientId, "entityId" to s.entityId, "scope" to "tax_authority") + extra +
                (days?.let { mapOf("expiresOn" to today().plusDays(it).toString()) } ?: emptyMap())
        var poa = create("poas", s.partner, body)
        poa.status shouldBe 201
        for (to in listOf("signing", "signed", "active")) {
            poa =
                move(
                    "poas/${poa.id}",
                    s.partner,
                    poa.ifMatch(),
                    to,
                    if (to ==
                        "signed"
                    ) {
                        mapOf("signedOn" to today().minusDays(30).toString())
                    } else {
                        emptyMap()
                    },
                )
        }
        poa.body!!["status"]["key"].asText() shouldBe "active"
        return poa
    }

    private fun filers(
        who: Member,
        entityId: String,
        authority: String = "nra",
    ) = get("entities/$entityId/filing-authority?authority=$authority", who)

    private fun notices(
        field: String,
        id: String,
    ): List<com.fasterxml.jackson.databind.JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'notify.requested' and payload -> 'refs' ->> ? = ? order by created_at, id",
            ).params(field, id)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    @Test
    fun `a power of attorney names its holder and what it covers, a certificate its issuer and serial`() {
        val s = setup()
        val base = mapOf("clientId" to s.clientId, "entityId" to s.entityId, "scope" to "tax_authority")
        create("poas", s.partner, base + mapOf("holderKind" to "member")).body!!["errors"][0].run {
            this["field"].asText() shouldBe "holderId"
            this["code"].asText() shouldBe "required"
        }
        create(
            "poas",
            s.partner,
            base + mapOf("holderKind" to "member", "holderId" to someone()),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "not_member"
        create(
            "poas",
            s.partner,
            base + mapOf("holderKind" to "firm", "holderId" to s.lead.sub),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "not_allowed"
        create(
            "poas",
            s.partner,
            base + mapOf("capabilities" to listOf("filing", "teleport")),
        ).body!!["errors"][0]["code"].asText() shouldBe
            "invalid"
        val ok =
            create(
                "poas",
                s.partner,
                base +
                    mapOf(
                        "holderKind" to "member",
                        "holderId" to s.lead.sub,
                        "capabilities" to listOf("representation", "filing", "filing"),
                    ),
            )
        ok.status shouldBe 201
        ok.body!!["data"]["capabilities"].map { it.asText() } shouldContainExactly listOf("filing", "representation")
        create("poas", s.partner, base).body!!["data"]["holderKind"].asText() shouldBe "firm"

        val kep =
            create(
                "keps",
                s.partner,
                mapOf(
                    "holderId" to s.lead.sub,
                    "expiresOn" to today().plusDays(90).toString(),
                    "issuer" to "b_trust",
                    "serial" to "0A:1B:2C:3D:4E:5F",
                ),
            )
        kep.status shouldBe 201
        kep.body!!["data"]["issuer"].asText() shouldBe "b_trust"
        create(
            "keps",
            s.partner,
            mapOf("holderId" to s.partner.sub, "expiresOn" to today().plusDays(90).toString(), "issuer" to "nobody"),
        ).status shouldBe
            400
        create(
            "keps",
            s.partner,
            mapOf(
                "holderId" to s.partner.sub,
                "expiresOn" to today().plusDays(90).toString(),
                "serial" to "my private key password",
            ),
        ).status shouldBe
            400
    }

    @Test
    fun `who may file are members with a valid filing power, or the assigned members under the firm's power`() {
        val s = setup()
        val holder = accountant(s.firm)
        val other = accountant(s.firm)
        filers(s.partner, s.entityId).body!!["filers"].size() shouldBe 0

        val memberPoa = activePoa(s, mapOf("holderKind" to "member", "holderId" to holder.sub, "capabilities" to listOf("filing")))
        activePoa(s, mapOf("holderKind" to "member", "holderId" to other.sub, "capabilities" to listOf("eservices")))
        activePoa(
            s,
            mapOf(
                "holderKind" to "member",
                "holderId" to other.sub,
                "scope" to "social_security",
                "capabilities" to listOf("filing"),
            ),
        )
        activePoa(s, mapOf("holderKind" to "member", "holderId" to other.sub, "capabilities" to listOf("filing")), days = -3)
        val view = filers(s.partner, s.entityId).body!!
        view["filers"].map { it["memberId"].asText() to it["via"].asText() } shouldContainExactly listOf(holder.sub to "member_poa")
        view["filers"][0]["poaId"].asText() shouldBe memberPoa.id
        view["firmPower"].isNull shouldBe true
        filers(s.partner, s.entityId, "nssi").body!!["filers"].map { it["memberId"].asText() } shouldContainExactly listOf(other.sub)

        val firmPoa = activePoa(s, mapOf("capabilities" to listOf("filing", "eservices")))
        val withFirm = filers(s.partner, s.entityId).body!!
        withFirm["firmPower"]["poaId"].asText() shouldBe firmPoa.id
        withFirm["filers"].map { it["memberId"].asText() } shouldContainExactlyInAnyOrder listOf(holder.sub, s.lead.sub)
        withFirm["filers"].first { it["memberId"].asText() == s.lead.sub }["via"].asText() shouldBe "firm_poa"

        move("poas/${memberPoa.id}", s.partner, get("poas/${memberPoa.id}", s.partner).ifMatch(), "revoked")
        filers(s.partner, s.entityId).body!!["filers"].map { it["memberId"].asText() } shouldContainExactly listOf(s.lead.sub)
        filers(s.partner, s.entityId, "customs").status shouldBe 400
    }

    private fun asWork(
        entityId: String,
        firm: String,
        scope: String = Scopes.FILERS_READ,
        target: String = "practice-service",
    ): Answer =
        read(
            mvc
                .get("/v1/internal/entities/$entityId/filing-authority?firmId=$firm") {
                    header("Authorization", "Bearer ${tokens.service("taxfiller-work-service", setOf(scope), target)}")
                }.andReturn()
                .response,
        )

    @Test
    fun `work-service's filers token reads the same view for the firm it names, and nothing else does`() {
        val s = setup()
        val holder = accountant(s.firm)
        activePoa(s, mapOf("holderKind" to "member", "holderId" to holder.sub, "capabilities" to listOf("filing")))
        val view = asWork(s.entityId, s.firm)
        view.status shouldBe 200
        view.body!!["filers"].map { it["memberId"].asText() } shouldContainExactly listOf(holder.sub)
        asWork(s.entityId, newFirm()).status shouldBe 404
        asWork(s.entityId, s.firm, Scopes.CONTACTS_MATCH).status shouldBe 403
        asWork(s.entityId, s.firm, target = "filing-service").status shouldBe 401
        read(
            mvc
                .get("/v1/internal/entities/${s.entityId}/filing-authority?firmId=${s.firm}") {
                    header("Authorization", "Bearer ${s.partner.token}")
                }.andReturn()
                .response,
        ).status shouldBe 403
    }

    @Test
    fun `a restricted client's entity is 404 to unassigned members and a draft power grants nothing`() {
        val s = setup()
        val outsider = accountant(s.firm)
        create(
            "poas",
            s.partner,
            mapOf(
                "clientId" to s.clientId,
                "entityId" to s.entityId,
                "scope" to "tax_authority",
                "capabilities" to listOf("filing"),
            ),
        )
        filers(s.partner, s.entityId).body!!["firmPower"].isNull shouldBe true
        val assignment = get("assignments?client=${s.clientId}", s.partner).body!!["items"][0]
        patch(
            "assignments/${assignment["id"].asText()}",
            s.partner,
            "\"${assignment["version"].asInt()}\"",
            mapOf("restricted" to true),
        ).status shouldBe
            200
        filers(outsider, s.entityId).status shouldBe 404
        filers(s.lead, s.entityId).status shouldBe 200
    }

    @Test
    fun `the sweep warns at 30 days, 7 days and on expiry, once each, to the lead and the holder`() {
        val s = setup()
        val holder = accountant(s.firm)
        val poa = activePoa(s, mapOf("holderKind" to "member", "holderId" to holder.sub, "capabilities" to listOf("filing")), days = 31)
        val today = today()
        sweep.runOn(today)
        notices("poaId", poa.id).size shouldBe 0
        sweep.runOn(today.plusDays(1))
        val first = notices("poaId", poa.id).single()
        first["eventKey"].asText() shouldBe "practice.poa.expiring_30"
        first["recipientAudience"].asText() shouldBe "member"
        first["recipientIds"].map { it.asText() } shouldContainExactlyInAnyOrder listOf(s.lead.sub, holder.sub)
        first["refs"]["clientId"].asText() shouldBe s.clientId
        first.toString() shouldNotContain "Example"
        sweep.runOn(today.plusDays(1))
        sweep.runOn(today.plusDays(10))
        notices("poaId", poa.id).size shouldBe 1
        sweep.runOn(today.plusDays(24))
        notices("poaId", poa.id).map { it["eventKey"].asText() } shouldContainExactly
            listOf("practice.poa.expiring_30", "practice.poa.expiring_7")
        sweep.runOn(today.plusDays(25))
        sweep.runOn(today.plusDays(31))
        sweep.runOn(today.plusDays(40))
        notices("poaId", poa.id).map { it["eventKey"].asText() } shouldContainExactly
            listOf("practice.poa.expiring_30", "practice.poa.expiring_7", "practice.poa.expiring_expired")
    }

    @Test
    fun `a run that finds the item already near its end sends the sharpest warning only, and a renewal starts over`() {
        val s = setup()
        val poa = activePoa(s, emptyMap(), days = 5)
        sweep.runOn(today())
        notices("poaId", poa.id).map { it["eventKey"].asText() } shouldContainExactly listOf("practice.poa.expiring_7")
        notices("poaId", poa.id).single()["recipientIds"].map { it.asText() } shouldContainExactly listOf(s.lead.sub)
        var current = get("poas/${poa.id}", s.partner)
        current = move("poas/${poa.id}", s.partner, current.ifMatch(), "renewing")
        move(
            "poas/${poa.id}",
            s.partner,
            current.ifMatch(),
            "active",
            mapOf(
                "signedOn" to today().toString(),
                "expiresOn" to today().plusDays(20).toString(),
            ),
        )
        sweep.runOn(today())
        notices("poaId", poa.id).map { it["eventKey"].asText() } shouldContainExactly
            listOf("practice.poa.expiring_7", "practice.poa.expiring_30")
    }

    @Test
    fun `a certificate warns its holder, an inactive holder and a revoked or flag-less case are left out`() {
        val s = setup()
        val holder = accountant(s.firm)
        val kep = create("keps", s.partner, mapOf("holderId" to holder.sub, "expiresOn" to today().plusDays(6).toString()))
        kep.status shouldBe 201
        val gone = accountant(s.firm)
        val goneKep = create("keps", s.partner, mapOf("holderId" to gone.sub, "expiresOn" to today().plusDays(6).toString()))
        val off =
            bg.taxfiller.messaging.MemberDeactivated(
                UUID.randomUUID(),
                FIXED_INSTANT,
                UUID.fromString(s.firm),
                UUID.fromString(s.partner.sub),
                UUID.randomUUID(),
                UUID.fromString(gone.sub),
                null,
            )
        memberEvents.onDeactivated(
            bg.taxfiller.messaging.Event(
                bg.taxfiller.messaging.FirmEvents.MEMBER_DEACTIVATED,
                json.writeValueAsBytes(off),
                off.eventId.toString(),
                1,
            ),
        )
        val revoked = activePoa(s, emptyMap(), days = 6)
        move("poas/${revoked.id}", s.partner, get("poas/${revoked.id}", s.partner).ifMatch(), "revoked")
        sweep.runOn(today())
        val sent = notices("kepId", kep.id).single()
        sent["eventKey"].asText() shouldBe "practice.kep.expiring_7"
        sent["recipientAudience"].asText() shouldBe "member"
        sent["recipientIds"].map { it.asText() } shouldContainExactly listOf(holder.sub)
        notices("kepId", goneKep.id).size shouldBe 0
        notices("poaId", revoked.id).size shouldBe 0
    }
}
