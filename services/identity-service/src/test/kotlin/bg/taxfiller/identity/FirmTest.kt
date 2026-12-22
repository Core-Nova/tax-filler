package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.nimbusds.jwt.SignedJWT
import io.kotest.matchers.collections.shouldContain
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.patch
import org.springframework.test.web.servlet.post
import java.util.UUID

/** AX04: creating firms, the active firm and its token claims, members, roles, the last partner and deactivation. */
class FirmTest : FirmTestBase() {
    private fun transition(
        caller: org.springframework.test.web.servlet.request.RequestPostProcessor,
        member: String,
        to: String,
        handoverTo: String? = null,
    ) = mvc.post("/v1/members/$member/transitions") {
        with(caller)
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(mapOf("to" to to, "input" to mapOf("handoverTo" to handoverTo)))
    }

    @Test
    fun `only an accountant with a second factor creates a firm, and becomes its active partner`() {
        val (plain, _) = createUser()
        val (noFactor, _) = createUser(Role.ACCOUNTANT)
        listOf(plain to "permission_missing", noFactor to "second_factor_required").forEach { (id, code) ->
            mvc
                .post("/v1/firms") {
                    with(self(id))
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("name" to "Sample Books Ltd"))
                }.andExpect {
                    status { isForbidden() }
                    jsonPath("$.code") { value(code) }
                }
        }
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val current = body(mvc.get("/v1/firms/current") { with(member(owner.id, firm, "partner")) }.andExpect { status { isOk() } })
        current["defaultLanguage"].asText() shouldBe "bg"
        current["timezone"].asText() shouldBe "Europe/Sofia"
        val members = body(mvc.get("/v1/members") { with(member(owner.id, firm, "partner")) })["items"]
        members.single()["data"]["roles"].map { it.asText() } shouldContainExactly listOf("partner")
        members.single()["status"]["key"].asText() shouldBe "active"
        members.single()["actions"].map { it["key"].asText() } shouldContainExactly listOf("edit", "deactivate")
        outbox("identity.firm.created.v1", firm).single()["userId"].asText() shouldBe owner.id.toString()
        outbox("identity.member.joined.v1", firm).single()["roles"].map { it.asText() } shouldContainExactly listOf("partner")
    }

    @Test
    fun `a member lists their firms and switches only to one where they are active`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val first = createFirm(owner, "Sample Books Ltd")
        val second = createFirm(owner, "Example Ledger OOD")
        val stranger = accountWithSecondFactor(Role.ACCOUNTANT)
        val foreign = createFirm(stranger)
        val mine = body(mvc.get("/v1/users/me/firms") { with(self(owner.id)) }.andExpect { status { isOk() } })["items"]
        mine.map { it["firmId"].asText() } shouldContainExactlyInAnyOrder listOf(first, second)
        mine.single { it["active"].asBoolean() }["firmId"].asText() shouldBe second
        listOf(foreign, UUID.randomUUID().toString(), "not-a-uuid").forEach { id ->
            switchTo(owner.id, id).andExpect {
                status { isNotFound() }
                jsonPath("$.code") { value("firm_not_found") }
            }
        }
        switchTo(owner.id, first).andExpect { status { isNoContent() } }
        val after = body(mvc.get("/v1/users/me/firms") { with(self(owner.id)) })["items"]
        after.single { it["active"].asBoolean() }["firmId"].asText() shouldBe first
    }

    @Test
    fun `the issued token carries the active firm and its roles, and a refresh follows a switch`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val first = createFirm(owner, "Sample Books Ltd")
        val tokens = signIn(owner)
        val claims = SignedJWT.parse(tokens["access_token"].asText()).jwtClaimsSet
        claims.getStringClaim("ws") shouldBe first
        claims.getStringListClaim("ws_roles") shouldContainExactly listOf("partner")
        claims.getStringListClaim("amr") shouldContain "otp"
        val second = createFirm(owner, "Example Ledger OOD")
        val refreshed = body(refresh(tokens["refresh_token"].asText()).andExpect { status { isOk() } })
        SignedJWT.parse(refreshed["access_token"].asText()).jwtClaimsSet.getStringClaim("ws") shouldBe second
        val (_, plainEmail) = createUser()
        SignedJWT.parse(bffTokens(plainEmail)["access_token"].asText()).jwtClaimsSet.getClaim("ws") shouldBe null
    }

    @Test
    fun `members are those of the active firm, another firm's member is not found, and no firm is 404`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val other = accountWithSecondFactor(Role.ACCOUNTANT)
        val otherFirm = createFirm(other)
        val items = body(mvc.get("/v1/members") { with(member(owner.id, firm, "partner")) })["items"]
        items.map { it["firmId"].asText() }.toSet() shouldBe setOf(firm)
        mvc.get("/v1/members/${membershipId(otherFirm, other.id)}") { with(member(owner.id, firm, "partner")) }.andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("member_not_found") }
        }
        mvc.get("/v1/members") { with(self(owner.id)) }.andExpect { status { isNotFound() } }
        // a token that names a firm the caller is not a member of is refused at once
        mvc.get("/v1/members") { with(member(owner.id, otherFirm, "partner")) }.andExpect {
            jsonPath("$.code") { value("member_inactive") }
        }
    }

    @Test
    fun `reception reads the firm but cannot manage it`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (desk, deskEmail) = createUser()
        join(owner, firm, desk, deskEmail, "reception")
        val reception = member(desk, firm, "reception")
        val list = body(mvc.get("/v1/members") { with(reception) }.andExpect { status { isOk() } })
        list["items"].forEach { it["actions"].size() shouldBe 0 }
        mvc
            .patch("/v1/members/${membershipId(firm, owner.id)}") {
                with(reception)
                contentType = MediaType.APPLICATION_JSON
                content = """{"team":"Front desk"}"""
            }.andExpect { jsonPath("$.code") { value("partner_only") } }
        mvc
            .post("/v1/invites") {
                with(reception)
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to newEmail(), "roles" to listOf("accountant")))
            }.andExpect { jsonPath("$.code") { value("partner_only") } }
        mvc
            .patch("/v1/firms/current") {
                with(reception)
                header("If-Match", "1")
                contentType = MediaType.valueOf("application/merge-patch+json")
                content = """{"name":"Other Name Ltd"}"""
            }.andExpect { jsonPath("$.code") { value("partner_only") } }
    }

    @Test
    fun `the partner changes settings with the version, and a stale version is a conflict`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val changed =
            body(
                mvc
                    .patch("/v1/firms/current") {
                        with(member(owner.id, firm, "partner"))
                        header("If-Match", "\"1\"")
                        contentType = MediaType.valueOf("application/merge-patch+json")
                        content = """{"name":"Renamed Books Ltd","defaultLanguage":"en"}"""
                    }.andExpect { status { isOk() } },
            )
        changed["version"].asInt() shouldBe 2
        changed["timezone"].asText() shouldBe "Europe/Sofia"
        mvc
            .patch("/v1/firms/current") {
                with(member(owner.id, firm, "partner"))
                header("If-Match", "1")
                contentType = MediaType.valueOf("application/merge-patch+json")
                content = """{"timezone":"Europe/London"}"""
            }.andExpect {
                status { isConflict() }
                jsonPath("$.code") { value("record_changed") }
                jsonPath("$.currentVersion") { value(2) }
            }
    }

    @Test
    fun `the last active partner keeps the role and cannot be deactivated`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val partner = member(owner.id, firm, "partner")
        val own = membershipId(firm, owner.id)
        mvc
            .patch("/v1/members/$own") {
                with(partner)
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["accountant"]}"""
            }.andExpect { jsonPath("$.code") { value("last_partner") } }
        transition(partner, own, "inactive").andExpect { jsonPath("$.code") { value("last_partner") } }
        val (second, secondEmail) = createUser(Role.ACCOUNTANT)
        val joined = join(owner, firm, second, secondEmail, "partner", "accountant")
        val changed =
            body(
                mvc
                    .patch("/v1/members/$own") {
                        with(partner)
                        header("If-Match", "1")
                        contentType = MediaType.APPLICATION_JSON
                        content = """{"roles":["accountant"],"team":"Payroll"}"""
                    }.andExpect { status { isOk() } },
            )
        changed["data"]["team"].asText() shouldBe "Payroll"
        transition(member(second, firm, "partner"), joined["id"].asText(), "inactive").andExpect {
            jsonPath("$.code") { value("last_partner") }
        }
    }

    @Test
    fun `a change of roles writes identity member changed with ids and role keys, a change of team alone does not`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val (colleague, colleagueEmail) = createUser()
        join(owner, firm, colleague, colleagueEmail, "assistant")
        val memberId = membershipId(firm, colleague)
        val partner = member(owner.id, firm, "partner")
        mvc
            .patch("/v1/members/$memberId") {
                with(partner)
                contentType = MediaType.APPLICATION_JSON
                content = """{"team":"Payroll"}"""
            }.andExpect { status { isOk() } }
        outbox("identity.member.changed.v1", firm).isEmpty() shouldBe true
        mvc
            .patch("/v1/members/$memberId") {
                with(partner)
                contentType = MediaType.APPLICATION_JSON
                content = """{"roles":["accountant","assistant"]}"""
            }.andExpect { status { isOk() } }
        val event = outbox("identity.member.changed.v1", firm).single()
        event["memberId"].asText() shouldBe memberId
        event["userId"].asText() shouldBe colleague.toString()
        event["actorId"].asText() shouldBe owner.id.toString()
        event["roles"].map { it.asText() } shouldContainExactly listOf("accountant", "assistant")
        event.toString() shouldNotContain colleagueEmail
        event.toString() shouldNotContain "Payroll"
    }

    @Test
    fun `deactivation ends the sessions, writes the event and refuses the old token at once`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val colleague = accountWithSecondFactor()
        join(owner, firm, colleague.id, colleague.email, "accountant")
        val tokens = signIn(colleague)
        SignedJWT.parse(tokens["access_token"].asText()).jwtClaimsSet.getStringClaim("ws") shouldBe firm
        val bearer = "Bearer ${tokens["access_token"].asText()}"
        mvc.get("/v1/members") { header("Authorization", bearer) }.andExpect { status { isOk() } }

        val memberId = membershipId(firm, colleague.id)
        val handover = membershipId(firm, owner.id)
        val ended = body(transition(member(owner.id, firm, "partner"), memberId, "inactive", handover).andExpect { status { isOk() } })
        ended["status"]["key"].asText() shouldBe "inactive"
        ended["data"]["handoverTo"].asText() shouldBe handover
        ended["actions"].map { it["key"].asText() } shouldContain "reactivate"

        refresh(tokens["refresh_token"].asText()).andExpect { status { isBadRequest() } }
        mvc.get("/v1/members") { header("Authorization", bearer) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("member_inactive") }
        }
        val event = outbox("identity.member.deactivated.v1", firm).single()
        event["userId"].asText() shouldBe colleague.id.toString()
        event["handoverTo"].asText() shouldBe handover
        event.toString() shouldNotContain "@"
        jdbc
            .sql("select active_firm_id is null from app_user where id = ?")
            .param(colleague.id)
            .query(Boolean::class.java)
            .single() shouldBe true
        transition(member(owner.id, firm, "partner"), memberId, "inactive").andExpect { status { isConflict() } }
        transition(member(owner.id, firm, "partner"), memberId, "active").andExpect { status { isOk() } }
    }

    private fun switchTo(
        id: UUID,
        firm: String,
    ) = mvc.post("/v1/users/me/active-firm") {
        with(self(id))
        contentType = MediaType.APPLICATION_JSON
        content = json.writeValueAsString(mapOf("firmId" to firm))
    }
}
