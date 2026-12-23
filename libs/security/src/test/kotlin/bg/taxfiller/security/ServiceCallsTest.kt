package bg.taxfiller.security

import bg.taxfiller.security.authz.ServiceCall
import bg.taxfiller.security.authz.ServiceCallRefusal
import bg.taxfiller.security.authz.ServiceCalls
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ServiceCallsTest {
    private val tokens = TestTokens()
    private val verifier = tokens.verifier(serviceAudience = "tax-engine")

    @ServiceCall(scope = Scopes.DEADLINES_READ)
    private fun servicesOnly() = Unit

    @ServiceCall(scope = Scopes.DEADLINES_READ, people = true)
    private fun servicesAndPeople() = Unit

    private fun call(name: String): ServiceCall = javaClass.getDeclaredMethod(name).getAnnotation(ServiceCall::class.java)

    private fun client(
        scopes: Set<String> = setOf(Scopes.DEADLINES_READ),
        target: String = "tax-engine",
    ): Principal = verifier.verify(tokens.service("taxfiller-filing-service", scopes, target))

    @Test
    fun `a client token is read as one, with its audience`() {
        val p = client()
        p.isClientToken shouldBe true
        p.audience shouldBe setOf("tax-engine")
        verifier.verify(tokens.user("u-1")).isClientToken shouldBe false
    }

    @Test
    fun `a token fetched for another service is refused by the verifier`() {
        shouldThrow<InvalidTokenException> { verifier.verify(tokens.service("taxfiller-filing-service", emptySet(), "identity-service")) }
    }

    @Test
    fun `the right client token passes, a wrong scope or audience does not`() {
        ServiceCalls.refusal(client(), call("servicesOnly"), "tax-engine") shouldBe null
        ServiceCalls.refusal(client(setOf("flags:read")), call("servicesOnly"), "tax-engine") shouldBe ServiceCallRefusal.SCOPE_MISSING
        // the people's audience, which no real client token carries, is not this service's
        ServiceCalls.refusal(client(target = "taxfiller-api"), call("servicesOnly"), "tax-engine") shouldBe
            ServiceCallRefusal.WRONG_AUDIENCE
    }

    @Test
    fun `a person is refused on a services-only endpoint and let through where people may come`() {
        val person = verifier.verify(tokens.user("u-1"))
        ServiceCalls.refusal(person, call("servicesOnly"), "tax-engine") shouldBe ServiceCallRefusal.SERVICE_TOKEN_REQUIRED
        ServiceCalls.refusal(person, call("servicesAndPeople"), "tax-engine") shouldBe null
        ServiceCalls.refusal(person, null, "tax-engine") shouldBe null
    }

    @Test
    fun `a client token fails closed on an endpoint that declares no service call`() {
        ServiceCalls.refusal(client(), null, "tax-engine") shouldBe ServiceCallRefusal.NOT_A_SERVICE_ROUTE
        ServiceCalls.refusal(client(), null, "tax-engine", hasRequires = true) shouldBe null
    }

    @Test
    fun `every service scope names one target`() {
        Scopes.SERVICE_AUDIENCES.keys shouldBe
            setOf(
                Scopes.FLAGS_READ,
                Scopes.CONTACT_POINTS_READ,
                Scopes.DEADLINES_READ,
                Scopes.CONTACTS_MATCH,
                Scopes.FILES_INGEST,
                Scopes.PLAN_PERFORMANCE_WRITE,
                Scopes.SIGNUPS_READ,
                Scopes.DOCUMENTS_REQUIRED,
                Scopes.DOCUMENTS_RULES,
                Scopes.FILERS_READ,
            )
        Scopes.SERVICE_AUDIENCES.values.none { it == "taxfiller-api" } shouldBe true
        Scopes.SERVICE_AUDIENCES[Scopes.SIGNUPS_READ] shouldBe "identity-service"
        Scopes.SERVICE_AUDIENCES[Scopes.DOCUMENTS_REQUIRED] shouldBe "filing-service"
        Scopes.SERVICE_AUDIENCES[Scopes.FILERS_READ] shouldBe "practice-service"
        Scopes.SERVICE_AUDIENCES[Scopes.DOCUMENTS_RULES] shouldBe "tax-engine"
    }
}
