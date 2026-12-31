package bg.taxfiller.identity

import bg.taxfiller.security.Role
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.HttpHeaders
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.test.web.servlet.get
import java.util.UUID

/** M14: the owner exports the account's own data; secrets and hashes never leave. */
class AccountExportTest : IdentityTestBase() {
    private val chrome = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"

    private fun owner(id: UUID) = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")) }

    private fun export(id: UUID) = mvc.get("/v1/users/me/export") { with(owner(id)) }

    @Test
    fun `the export holds account, consents, session summary and the second factor as yes or no`() {
        val (id, email) = createUser()
        jdbc
            .sql(
                "insert into consent_record (user_id, purpose, version, decision, channel, decided_at) values (?, 'terms', '1', 'given', 'web', now())",
            ).param(id)
            .update()
        bffTokens(email, chrome)

        val raw =
            export(id)
                .andExpect {
                    status { isOk() }
                    header { string(HttpHeaders.CACHE_CONTROL, "no-store") }
                    jsonPath("$.account.id") { value(id.toString()) }
                    jsonPath("$.account.email") { value(email) }
                    jsonPath("$.account.emailVerified") { value(true) }
                    jsonPath("$.account.roles[0]") { value("TAX_USER") }
                    jsonPath("$.consents.length()") { value(1) }
                    jsonPath("$.consents[0].kind") { value("terms") }
                    jsonPath("$.consents[0].version") { value("1") }
                    jsonPath("$.consents[0].decision") { value("given") }
                    jsonPath("$.consents[0].channel") { value("web") }
                    jsonPath("$.sessions.length()") { value(1) }
                    jsonPath("$.sessions[0].device") { value("Chrome on Windows") }
                    jsonPath("$.mfa.enrolled") { value(false) }
                }.andReturn()
                .response.contentAsString
        val hash =
            jdbc
                .sql("select password_hash from app_user where id = ?")
                .param(id)
                .query(String::class.java)
                .single()
        raw shouldNotContain hash
        raw shouldNotContain "password"
        raw shouldNotContain "secret"
        raw shouldNotContain "recovery"
        raw shouldNotContain "Mozilla"
    }

    @Test
    fun `a confirmed second factor shows as enrolled and nothing of it is in the file`() {
        val (id, _) = createUser()
        jdbc
            .sql(
                "insert into user_totp (user_id, secret_cipher, confirmed, created_at, confirmed_at) " +
                    "values (?, 'CIPHER-MARKER', true, now(), now())",
            ).param(id)
            .update()
        val raw =
            export(id)
                .andExpect { jsonPath("$.mfa.enrolled") { value(true) } }
                .andReturn()
                .response.contentAsString
        raw shouldNotContain "CIPHER-MARKER"
    }

    @Test
    fun `only the data of the caller is exported`() {
        val (id, email) = createUser()
        val (_, otherEmail) = createUser()
        val raw = export(id).andReturn().response.contentAsString
        raw.contains(email) shouldBe true
        raw shouldNotContain otherEmail
    }

    @Test
    fun `V49 the export holds the linked Google account, the accountant profile, the access given and the acceptances`() {
        val (id, _) = createUser(Role.ACCOUNTANT)
        val (accountant, accountantEmail) = createUser(Role.ACCOUNTANT)
        val subject = "sub-${UUID.randomUUID()}"
        jdbc
            .sql("insert into external_identity (user_id, provider, subject, linked_at) values (?, 'google', ?, now())")
            .params(id, subject)
            .update()
        grant(client = id, accountant = accountant)
        jdbc
            .sql(
                "insert into legal_acceptance (accepted_by, document, version, accepted_at) values (?, 'accountant-terms', 'draft', now())",
            ).param(id)
            .update()
        val raw =
            export(id)
                .andExpect {
                    status { isOk() }
                    jsonPath("$.linkedAccounts[0].provider") { value("google") }
                    jsonPath("$.linkedAccounts[0].accountId") { value(subject) }
                    jsonPath("$.linkedAccounts[0].linkedAt") { exists() }
                    jsonPath("$.accountantProfile.displayName") { value("Test accountant") }
                    jsonPath("$.accountantProfile.status") { value("verified") }
                    jsonPath("$.accountantProfile.decidedBy") { doesNotExist() }
                    jsonPath("$.accessGiven.length()") { value(1) }
                    jsonPath("$.accessGiven[0].accountantUserId") { value(accountant.toString()) }
                    jsonPath("$.accessGiven[0].scopes[0]") { value("case:read") }
                    jsonPath("$.accessGiven[0].taxYears[0]") { value(2025) }
                    jsonPath("$.accessGiven[0].status") { value("active") }
                    jsonPath("$.acceptances[0].document") { value("accountant-terms") }
                    jsonPath("$.acceptances[0].firmId") { value(null) }
                }.andReturn()
                .response.contentAsString
        raw shouldNotContain accountantEmail

        // access somebody holds is the client's data, not theirs
        export(accountant).andExpect {
            jsonPath("$.accessGiven.length()") { value(0) }
            jsonPath("$.linkedAccounts.length()") { value(0) }
        }
    }

    @Test
    fun `V49 a person without any of them gets empty parts`() {
        val (id, _) = createUser()
        export(id).andExpect {
            status { isOk() }
            jsonPath("$.linkedAccounts.length()") { value(0) }
            jsonPath("$.accountantProfile") { value(null) }
            jsonPath("$.accessGiven.length()") { value(0) }
            jsonPath("$.acceptances.length()") { value(0) }
        }
    }

    private fun grant(
        client: UUID,
        accountant: UUID,
    ) {
        jdbc
            .sql(
                "insert into delegation_grant (id, client_user_id, accountant_user_id, scopes, tax_years, expires_at, status, " +
                    "created_at) values (?, ?, ?, array['case:read'], array[2025], now() + interval '30 days', 'active', now())",
            ).params(UUID.randomUUID(), client, accountant)
            .update()
    }

    @Test
    fun `a delegated token and a missing token are refused, a deleted account is not found`() {
        val (id, _) = createUser()
        val delegated =
            jwt().jwt {
                it
                    .subject(id.toString())
                    .claim("act", mapOf("sub" to UUID.randomUUID().toString()))
                    .claim("delegation_id", "grant-1")
            }
        mvc.get("/v1/users/me/export") { with(delegated) }.andExpect {
            status { isForbidden() }
            jsonPath("$.code") { value("owner_in_person_required") }
        }
        mvc.get("/v1/users/me/export").andExpect { status { isUnauthorized() } }
        export(UUID.randomUUID()).andExpect { status { isNotFound() } }
    }
}
