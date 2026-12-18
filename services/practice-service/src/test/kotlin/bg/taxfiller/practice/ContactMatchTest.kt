package bg.taxfiller.practice

import bg.taxfiller.security.Scopes
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post

/**
 * AF14: conversation-service's sender matching (`POST /v1/internal/contact-matches`), for its machine token only.
 * Made-up addresses on example.test.
 */
class ContactMatchTest : PracticeTestBase() {
    private fun ask(
        token: String,
        firm: String,
        email: String,
    ): Answer =
        read(
            mvc
                .post("/v1/internal/contact-matches") {
                    header("Authorization", "Bearer $token")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(mapOf("firmId" to firm, "email" to email))
                }.andReturn()
                .response,
        )

    private fun conversation(
        scope: String = Scopes.CONTACTS_MATCH,
        target: String = "practice-service",
    ): String = tokens.service("taxfiller-conversation-service", setOf(scope), target)

    @Test
    fun `an active contact's address names its client and its one entity, case ignored`() {
        val partner = partner(newFirm())
        val client = newClient(partner)
        val entity = entityOf(partner, client.id)
        val email = "match-${someone().take(6)}@example.test"
        val contact =
            create(
                "contacts",
                partner,
                mapOf(
                    "clientId" to client.id,
                    "name" to "Example Person",
                    "email" to email,
                    "roles" to listOf(mapOf("entityId" to entity.id, "role" to "director")),
                ),
            )
        contact.status shouldBe 201
        val answer = ask(conversation(), partner.firm, email.uppercase())
        answer.status shouldBe 200
        val matches = answer.body!!["matches"]
        matches.size() shouldBe 1
        matches[0]["clientId"].asText() shouldBe client.id
        matches[0]["contactId"].asText() shouldBe contact.id
        matches[0]["entityId"].asText() shouldBe entity.id
        answer.body.toString().contains(email) shouldBe false
        ask(conversation(), newFirm(), email).body!!["matches"].size() shouldBe 0
        move("contacts/${contact.id}", partner, contact.ifMatch(), "inactive").status shouldBe 200
        ask(conversation(), partner.firm, email).body!!["matches"].size() shouldBe 0
    }

    @Test
    fun `only conversation-service's token for practice with the scope is answered`() {
        val partner = partner(newFirm())
        ask(partner.token, partner.firm, "a@example.test").status shouldBe 403
        ask(conversation(Scopes.DEADLINES_READ), partner.firm, "a@example.test").status shouldBe 403
        ask(conversation(target = "document-service"), partner.firm, "a@example.test").status shouldBe 401
        ask(conversation(), partner.firm, "not-an-address").status shouldBe 400
    }
}
