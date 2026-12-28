package bg.taxfiller.billing

import bg.taxfiller.billing.event.CaseEventsListener
import bg.taxfiller.messaging.CaseEvents
import bg.taxfiller.messaging.Event
import bg.taxfiller.security.Role
import com.nimbusds.jwt.JWTClaimsSet
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put
import java.time.Instant
import java.util.Date

/**
 * Client slots (AC08): the case events take and free slots, the counts are right in any order and on redelivery, and the
 * routes answer only the person in their own verified workspace, or staff. Synthetic ids only.
 */
class SlotTest : BillingTestBase() {
    @Autowired lateinit var cases: CaseEventsListener

    @Autowired lateinit var membership: FakeWorkspaceMembership

    private val season = 2026

    private fun event(
        workspace: String?,
        taxpayer: String?,
        caseId: String = someone(),
        year: Int = season,
        at: Instant = FIXED_INSTANT,
    ): Event {
        val payload =
            mutableMapOf<String, Any?>("eventId" to someone(), "occurredAt" to at.toString(), "caseId" to caseId, "taxYear" to year)
        workspace?.let { payload["workspaceId"] = it }
        taxpayer?.let { payload["taxpayerId"] = it }
        return Event(CaseEvents.CREATED, json.writeValueAsBytes(payload), null, 1)
    }

    private fun counts(workspace: String): Pair<Int, Int> {
        val owner = ownerOf(workspace)
        val body = getSlots(workspace, owner).body!!
        return body["used"].asInt() to body["limit"].asInt()
    }

    private fun ownerOf(workspace: String): String {
        val sub = someone()
        membership.add(workspace, sub)
        return tokens.sign(
            JWTClaimsSet
                .Builder()
                .subject(sub)
                .issuer(tokens.issuer)
                .audience(tokens.audience)
                // test-quality: allow-clock token is validated against the real time by the resource server
                .issueTime(Date.from(Instant.now().minusSeconds(1)))
                // test-quality: allow-clock token is validated against the real time by the resource server
                .expirationTime(Date.from(Instant.now().plusSeconds(600)))
                .claim("roles", listOf(Role.ACCOUNTANT.name))
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
                .claim("sid", "session-test")
                .claim("ws", workspace)
                .claim("tier", "accountant")
                .build(),
        )
    }

    /** A custodian token as identity's exchange signs it (AC05): the taxpayer as `sub`, the accountant as actor, no grant. */
    private fun custodian(
        taxpayer: String,
        workspace: String,
        tier: String = "accountant",
    ): String =
        tokens.sign(
            JWTClaimsSet
                .Builder()
                .subject(taxpayer)
                .issuer(tokens.issuer)
                .audience(tokens.audience)
                // test-quality: allow-clock token is validated against the real time by the resource server
                .issueTime(Date.from(Instant.now().minusSeconds(1)))
                // test-quality: allow-clock token is validated against the real time by the resource server
                .expirationTime(Date.from(Instant.now().plusSeconds(300)))
                .claim("roles", emptyList<String>())
                .claim("act", mapOf("sub" to someone(), "tier" to tier))
                .claim("ws", workspace)
                .claim("scope", "case:read case:write documents:read documents:write filing:prepare")
                .claim("amr", listOf("pwd"))
                .claim("azp", "taxfiller-bff")
                .build(),
        )

    private fun facts(
        workspace: String,
        token: String,
        taxpayer: String?,
    ): Answer = getSlots(workspace, token, path = "slots/$season/facts", query = taxpayer?.let { "taxpayerId=$it" } ?: "")

    private fun getSlots(
        workspace: String,
        token: String,
        query: String = "season=$season",
        path: String = "slots",
    ): Answer =
        read(
            mvc
                .get("/v1/workspaces/$workspace/$path?$query") { header("Authorization", "Bearer $token") }
                .andReturn()
                .response,
        )

    private fun admin(): String = tokens.user(someone(), setOf(Role.ADMIN))

    private fun setLimit(
        workspace: String,
        count: Int,
        token: String = admin(),
    ): Answer =
        read(
            mvc
                .put("/v1/workspaces/$workspace/slots/$season") {
                    header("Authorization", "Bearer $token")
                    contentType = org.springframework.http.MediaType.APPLICATION_JSON
                    content = """{"count":$count}"""
                }.andReturn()
                .response,
        )

    @Test
    fun `a client takes one slot with the first case of the season and a second case takes none`() {
        val ws = someone()
        val client = someone()
        cases.onCreated(event(ws, client))
        cases.onCreated(event(ws, client))
        cases.onCreated(event(ws, someone()))
        counts(ws).first shouldBe 2
        val other = someone()
        counts(other).first shouldBe 0
    }

    @Test
    fun `the same client in another season takes another slot and a personal case takes none`() {
        val ws = someone()
        val client = someone()
        cases.onCreated(event(ws, client))
        cases.onCreated(event(ws, client, year = season - 1))
        cases.onCreated(event(null, null))
        cases.onCreated(event(ws, null))
        counts(ws).first shouldBe 1
        getSlots(ws, ownerOf(ws), "season=${season - 1}").body!!["used"].asInt() shouldBe 1
    }

    @Test
    fun `a case deleted before preparation frees the slot, one deleted after keeps it`() {
        val ws = someone()
        val client = someone()
        val caseA = someone()
        cases.onCreated(event(ws, client, caseA))
        counts(ws).first shouldBe 1
        cases.onDeleted(event(ws, client, caseA))
        counts(ws).first shouldBe 0
        val caseB = someone()
        cases.onCreated(event(ws, client, caseB))
        cases.onPrepared(event(ws, client, caseB))
        cases.onDeleted(event(ws, client, caseB))
        counts(ws).first shouldBe 1
    }

    @Test
    fun `deleting one of two cases of a client keeps the slot the other holds`() {
        val ws = someone()
        val client = someone()
        val first = someone()
        cases.onCreated(event(ws, client, first))
        cases.onCreated(event(ws, client))
        cases.onDeleted(event(ws, client, first))
        counts(ws).first shouldBe 1
    }

    @Test
    fun `redelivery and any order of the events leave the same count`() {
        val ws = someone()
        val client = someone()
        val gone = someone()
        cases.onDeleted(event(ws, client, gone))
        cases.onCreated(event(ws, client, gone))
        cases.onCreated(event(ws, client, gone))
        counts(ws).first shouldBe 0
        val kept = someone()
        cases.onPrepared(event(ws, client, kept))
        cases.onCreated(event(ws, client, kept))
        cases.onCreated(event(ws, client, kept))
        cases.onDeleted(event(ws, client, kept))
        counts(ws).first shouldBe 1
        // the preparation event failed and is read only after the deletion that followed it
        val other = someone()
        val late = someone()
        cases.onCreated(event(ws, other, late))
        cases.onDeleted(event(ws, other, late))
        counts(ws).first shouldBe 1
        cases.onPrepared(event(ws, other, late))
        counts(ws).first shouldBe 2
    }

    @Test
    fun `the own workspace reads used, limit and whether a client holds a slot`() {
        val ws = someone()
        val client = someone()
        setLimit(ws, 5).status shouldBe 200
        cases.onCreated(event(ws, client))
        val owner = ownerOf(ws)
        val answer = getSlots(ws, owner, "season=$season&taxpayerId=$client")
        answer.status shouldBe 200
        answer.body!!["season"].asInt() shouldBe season
        answer.body!!["used"].asInt() shouldBe 1
        answer.body!!["limit"].asInt() shouldBe 5
        answer.body!!["held"].asBoolean() shouldBe true
        val stranger = getSlots(ws, owner, "season=$season&taxpayerId=${someone()}")
        stranger.body!!["held"].asBoolean() shouldBe false
        getSlots(ws, owner).body!!.has("held") shouldBe false
    }

    @Test
    fun `the facts route answers the counter and a change shows at once`() {
        val ws = someone()
        val owner = ownerOf(ws)
        setLimit(ws, 3)
        getSlots(ws, owner, path = "slots/$season/facts", query = "").body!!["used"].asInt() shouldBe 0
        cases.onCreated(event(ws, someone()))
        val facts = getSlots(ws, owner, path = "slots/$season/facts", query = "")
        facts.body!!["used"].asInt() shouldBe 1
        facts.body!!["limit"].asInt() shouldBe 3
        setLimit(ws, 9)
        getSlots(ws, owner, path = "slots/$season/facts", query = "").body!!["limit"].asInt() shouldBe 9
    }

    @Test
    fun `a person who is not a member of the workspace in their token gets nothing`() {
        val ws = someone()
        val claimed =
            tokens.sign(
                JWTClaimsSet
                    .Builder()
                    .subject(someone())
                    .issuer(tokens.issuer)
                    .audience(tokens.audience)
                    // test-quality: allow-clock token is validated against the real time by the resource server
                    .issueTime(Date.from(Instant.now().minusSeconds(1)))
                    // test-quality: allow-clock token is validated against the real time by the resource server
                    .expirationTime(Date.from(Instant.now().plusSeconds(600)))
                    .claim("roles", listOf(Role.ACCOUNTANT.name))
                    .claim("amr", listOf("pwd"))
                    .claim("azp", "taxfiller-bff")
                    .claim("ws", ws)
                    .claim("tier", "accountant")
                    .build(),
            )
        getSlots(ws, claimed).status shouldBe 404
        val mine = someone()
        getSlots(ws, ownerOf(mine)).status shouldBe 404
    }

    @Test
    fun `a personal account is told to take the accountant tier and a firm member without it gets no slots`() {
        val ws = someone()
        getSlots(ws, tokens.user(someone())).let {
            it.status shouldBe 403
            it.code shouldBe "tier_required"
        }
        getSlots(ws, partner(ws).token).status shouldBe 403
    }

    @Test
    fun `only staff set the entitlement and a missing row means no slots`() {
        val ws = someone()
        setLimit(ws, 4, ownerOf(ws)).status shouldBe 403
        setLimit(ws, 4, partner(ws).token).status shouldBe 403
        counts(ws) shouldBe (0 to 0)
        setLimit(ws, 4).status shouldBe 200
        counts(ws) shouldBe (0 to 4)
        setLimit(ws, 0).status shouldBe 200
        counts(ws) shouldBe (0 to 0)
        setLimit(ws, -1).status shouldBe 400
        outboxWhere("audit.decision.v1", "permission", "slots.manage").isNotEmpty() shouldBe true
    }

    @Test
    fun `a season outside the supported years is a validation error`() {
        val ws = someone()
        getSlots(ws, ownerOf(ws), "season=1999").status shouldBe 400
        getSlots(ws, ownerOf(ws), "").status shouldBe 400
    }

    @Test
    fun `the custodian of a client of the workspace reads that client's slot facts, recorded as custodian`() {
        val ws = someone()
        val client = someone()
        setLimit(ws, 2)
        cases.onCreated(event(ws, someone()))
        val answer = facts(ws, custodian(client, ws), client)
        answer.status shouldBe 200
        answer.body!!["used"].asInt() shouldBe 1
        answer.body!!["limit"].asInt() shouldBe 2
        answer.body!!["held"].asBoolean() shouldBe false
        val records = outboxWhere("audit.decision.v1", "owner", client)
        records.map { it["permission"].asText() to it["relationship"].asText() } shouldBe listOf("slots.read" to "custodian")
    }

    @Test
    fun `a custodian token reaches nothing else, not another workspace, client or slot route`() {
        val ws = someone()
        val client = someone()
        facts(ws, custodian(client, someone()), client).let {
            it.status shouldBe 403
            it.code shouldBe "workspace_mismatch"
        }
        facts(ws, custodian(client, ws), null).status shouldBe 404
        facts(ws, custodian(someone(), ws), client).status shouldBe 404
        getSlots(ws, custodian(client, ws), "season=$season&taxpayerId=$client").status shouldBe 404
        setLimit(ws, 9, custodian(client, ws)).status shouldBe 403
        facts(ws, custodian(client, ws, tier = "personal"), client).let {
            it.status shouldBe 403
            it.code shouldBe "tier_required"
        }
    }

    @Test
    fun `the facts route refuses a personal token, a delegate and a stranger's workspace claim`() {
        val ws = someone()
        val client = someone()
        facts(ws, tokens.user(client), client).let {
            it.status shouldBe 403
            it.code shouldBe "tier_required"
        }
        facts(ws, tokens.delegated(client, someone(), setOf("case:read"), setOf(season)), client).status shouldBe 403
        facts(ws, ownerOf(someone()), client).status shouldBe 404
        facts(ws, ownerOf(ws), client).status shouldBe 200
    }
}
