package bg.taxfiller.identity

import bg.taxfiller.security.Role
import com.fasterxml.jackson.databind.JsonNode
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.ResultActionsDsl
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.request.RequestPostProcessor
import java.util.UUID

/**
 * V46 (review L1-15): a firm exists only with the accountant terms and the data processing addendum accepted for it, an
 * accountant profile only with the accountant terms; what is missing for older ones is read, and only a partner, in person,
 * accepts for the firm.
 */
class LegalAcceptanceTest : FirmTestBase() {
    private data class Row(
        val firm: UUID?,
        val by: UUID,
        val document: String,
        val version: String,
    )

    private fun rows(by: UUID): List<Row> =
        jdbc
            .sql("select firm_id, accepted_by, document, version from legal_acceptance where accepted_by = ? order by id")
            .param(by)
            .query { rs, _ ->
                Row(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java), rs.getString(3), rs.getString(4))
            }.list()

    private fun postJson(
        path: String,
        caller: RequestPostProcessor,
        body: Any,
    ): ResultActionsDsl =
        mvc.post(path) {
            with(caller)
            contentType = MediaType.APPLICATION_JSON
            content = json.writeValueAsString(body)
        }

    private fun create(
        owner: Account,
        acceptances: Any?,
    ) = postJson("/v1/firms", self(owner.id, Role.ACCOUNTANT), mapOf("name" to "Sample Books Ltd", "acceptances" to acceptances))

    private fun accept(
        caller: RequestPostProcessor,
        acceptances: List<Map<String, String>> = firmAcceptances(),
    ) = postJson(FIRM_PATH, caller, mapOf("acceptances" to acceptances))

    private fun read(
        path: String,
        caller: RequestPostProcessor,
    ): JsonNode = body(mvc.get(path) { with(caller) }.andExpect { status { isOk() } })

    private fun refused(
        result: ResultActionsDsl,
        status: Int,
        code: String,
        vararg documents: String,
    ) {
        result.andExpect {
            status { isEqualTo(status) }
            jsonPath("$.code") { value(code) }
        }
        if (documents.isNotEmpty()) body(result)["documents"].map { it.asText() } shouldContainExactly documents.toList()
    }

    private fun firmsOf(id: UUID): Int =
        jdbc
            .sql("select count(*) from firm where created_by = ?")
            .param(id)
            .query(Int::class.java)
            .single()

    /** A firm as they were before V46: no acceptance on record. */
    private fun forgetAcceptances(firm: String) {
        jdbc.sql("delete from legal_acceptance where firm_id = ?::uuid").param(firm).update()
    }

    @Test
    fun `a new firm records both documents with the firm, the person, the version and the time`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        val version = legalCatalogue.document("accountant-terms")!!.version
        rows(owner.id) shouldContainExactly
            listOf("accountant-terms", "data-processing-addendum").map { Row(UUID.fromString(firm), owner.id, it, version) }

        val state = read(FIRM_PATH, member(owner.id, firm, "partner"))
        state["requiresAcceptance"].asBoolean() shouldBe false
        state["documents"].map { it["document"].asText() } shouldContainExactly listOf("accountant-terms", "data-processing-addendum")
        state["documents"].forEach {
            it["acceptedVersion"].asText() shouldBe it["currentVersion"].asText()
            it["acceptedBy"].asText() shouldBe owner.id.toString()
            it["acceptedAt"].isNull shouldBe false
        }
    }

    @Test
    fun `without both documents at the version in force no firm is created and nothing is recorded`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        refused(create(owner, null), 400, "terms_not_accepted", "accountant-terms", "data-processing-addendum")
        refused(create(owner, emptyList<Any>()), 400, "terms_not_accepted", "accountant-terms", "data-processing-addendum")
        refused(create(owner, accepting("accountant-terms")), 400, "terms_not_accepted", "data-processing-addendum")
        val old = mapOf("document" to "data-processing-addendum", "version" to "never-in-force")
        refused(create(owner, accepting("accountant-terms") + old), 409, "outdated_version", "data-processing-addendum")
        refused(create(owner, firmAcceptances() + accepting("privacy")), 400, "unknown_document")
        refused(create(owner, listOf(mapOf("document" to "", "version" to ""))), 400, "validation_failed")
        firmsOf(owner.id) shouldBe 0
        rows(owner.id).shouldBeEmpty()
    }

    @Test
    fun `who may not create a firm is refused before the documents are looked at`() {
        val (plain, _) = createUser()
        refused(postJson("/v1/firms", self(plain), mapOf("name" to "Sample Books Ltd")), 403, "permission_missing")
        rows(plain).shouldBeEmpty()
    }

    @Test
    fun `an older firm keeps working, every member sees what is missing and a partner accepts it once`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        forgetAcceptances(firm)
        val (assistant, email) = createUser()
        join(owner, firm, assistant, email, "assistant")

        // not locked out: the firm is read and changed as before
        mvc.get("/v1/firms/current") { with(member(owner.id, firm, "partner")) }.andExpect { status { isOk() } }
        val state = read(FIRM_PATH, member(assistant, firm, "assistant"))
        state["requiresAcceptance"].asBoolean() shouldBe true
        state["documents"].forEach {
            it["requiresAcceptance"].asBoolean() shouldBe true
            it["acceptedVersion"].isNull shouldBe true
        }

        val partner = member(owner.id, firm, "partner")
        val half = body(accept(partner, accepting("accountant-terms")).andExpect { status { isOk() } })
        half["documents"].filter { it["requiresAcceptance"].asBoolean() }.map { it["document"].asText() } shouldContainExactly
            listOf("data-processing-addendum")
        body(accept(partner).andExpect { status { isOk() } })["requiresAcceptance"].asBoolean() shouldBe false
        accept(partner).andExpect { status { isOk() } }
        rows(owner.id) shouldHaveSize 2
    }

    @Test
    fun `no other member, no former partner, no acting token and no other firm accepts for the firm`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        forgetAcceptances(firm)
        val (member, email) = createUser()
        join(owner, firm, member, email, "accountant")
        listOf("accountant", "assistant", "reception", "read-only").forEach {
            refused(accept(member(member, firm, it)), 403, "partner_only")
        }
        // the token still says partner, the membership no longer does
        refused(accept(member(member, firm, "partner")), 403, "partner_only")
        accept(acting(owner.id, firm)).andExpect { status { is4xxClientError() } }
        mvc.get(FIRM_PATH) { with(acting(owner.id, firm)) }.andExpect { status { is4xxClientError() } }
        val stranger = accountWithSecondFactor(Role.ACCOUNTANT)
        refused(accept(member(stranger.id, firm, "partner")), 403, "member_inactive")
        accept(self(owner.id)).andExpect { status { isNotFound() } }
        mvc.get(FIRM_PATH).andExpect { status { isUnauthorized() } }
        rows(owner.id).shouldBeEmpty()
        rows(member).shouldBeEmpty()
    }

    @Test
    fun `an old version, a foreign document and an empty list are refused for an existing firm too`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        val firm = createFirm(owner)
        forgetAcceptances(firm)
        val partner = member(owner.id, firm, "partner")
        refused(accept(partner, listOf(mapOf("document" to "accountant-terms", "version" to "old"))), 409, "outdated_version")
        refused(accept(partner, accepting("terms")), 400, "unknown_document")
        refused(accept(partner, emptyList()), 400, "validation_failed")
        postJson(FIRM_PATH, partner, emptyMap<String, Any>()).andExpect { status { isBadRequest() } }
        rows(owner.id).shouldBeEmpty()
    }

    @Test
    fun `an accountant profile needs the accountant terms the first time, and not again while they count`() {
        val (id, _) = createUser()
        val name = mapOf("displayName" to "Sample Accountant")
        listOf("/v1/users/me/accountant-profile", "/v1/users/me/tier/upgrade").forEach { path ->
            refused(postJson(path, self(id), name), 400, "terms_not_accepted", "accountant-terms")
            refused(postJson(path, self(id), name + ("acceptances" to firmAcceptances())), 400, "unknown_document")
            val old = listOf(mapOf("document" to "accountant-terms", "version" to "old"))
            refused(postJson(path, self(id), name + ("acceptances" to old)), 409, "outdated_version", "accountant-terms")
        }
        mvc.get("/v1/users/me/accountant-profile") { with(self(id)) }.andExpect { status { isNotFound() } }
        refused(mvc.get(OWN_PATH) { with(self(id)) }, 404, "accountant_profile_not_found")

        postJson("/v1/users/me/accountant-profile", self(id), name + ("acceptances" to accepting("accountant-terms")))
            .andExpect { status { isOk() } }
        postJson("/v1/users/me/accountant-profile", self(id), mapOf("displayName" to "Renamed")).andExpect { status { isOk() } }
        rows(id).single().let {
            it.firm shouldBe null
            it.document shouldBe "accountant-terms"
        }
        read(OWN_PATH, self(id))["requiresAcceptance"].asBoolean() shouldBe false
    }

    @Test
    fun `an older accountant profile reads as missing and the person accepts, never someone acting for them`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        read(OWN_PATH, self(id))["requiresAcceptance"].asBoolean() shouldBe true
        val body = mapOf("acceptances" to accepting("accountant-terms"))
        refused(postJson(OWN_PATH, acting(id, null), body), 403, "owner_in_person_required")
        val state = body(postJson(OWN_PATH, self(id), body).andExpect { status { isOk() } })
        state["requiresAcceptance"].asBoolean() shouldBe false
        postJson(OWN_PATH, self(id), body)
        rows(id) shouldHaveSize 1
    }

    @Test
    fun `accepting for a firm is not accepting for oneself`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        createFirm(owner)
        read(OWN_PATH, self(owner.id))["requiresAcceptance"].asBoolean() shouldBe true
    }

    @Test
    fun `deleting the account removes what the person accepted for themselves and keeps the firm's contract`() {
        val owner = accountWithSecondFactor(Role.ACCOUNTANT)
        createFirm(owner)
        postJson(OWN_PATH, self(owner.id), mapOf("acceptances" to accepting("accountant-terms"))).andExpect { status { isOk() } }
        rows(owner.id) shouldHaveSize 3
        mvc
            .delete("/v1/users/me") {
                with(self(owner.id))
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("password" to PASSWORD))
            }.andExpect { status { isAccepted() } }
        rows(owner.id).let { left ->
            left shouldHaveSize 2
            left.none { it.firm == null } shouldBe true
        }
    }

    /** A delegated token for [subject], with [firm] claimed as the active firm when given. */
    private fun acting(
        subject: UUID,
        firm: String?,
    ): RequestPostProcessor =
        jwt().jwt {
            it
                .subject(subject.toString())
                .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                .claim("delegation_id", UUID.randomUUID().toString())
                .claim("scope", "case:read")
                .claim("amr", listOf("pwd", "otp", "mfa"))
                .claim("azp", "taxfiller-bff")
            if (firm != null) it.claim("ws", firm).claim("ws_roles", listOf("partner"))
        }

    private companion object {
        const val FIRM_PATH = "/v1/firms/current/acceptances"
        const val OWN_PATH = "/v1/users/me/accountant-profile/acceptances"
    }
}
