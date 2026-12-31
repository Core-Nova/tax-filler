package bg.taxfiller.practice

import bg.taxfiller.messaging.Event
import bg.taxfiller.practice.event.SelfSignupListener
import bg.taxfiller.practice.model.SelfSignupDetails
import com.fasterxml.jackson.databind.JsonNode
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.test.web.servlet.put
import java.util.UUID

/**
 * The individual client journey's tests (AF56, AF59, AF62): one application with `portal.public_page`,
 * `portal.self_signup` and `portal.journey` on, identity's sign-up read faked ([FakeSelfSignups]) and identity's event
 * handed to the listener as the consumer would. Made-up names and addresses, random ids.
 */
@SpringBootTest(properties = [CONSUMERS_OFF, RELAY_OFF, JOURNEY_ON, ESIGN_ON])
@AutoConfigureMockMvc
@Import(TestBeans::class)
abstract class JourneyTestBase : PracticeTestBase() {
    @Autowired lateinit var selfSignups: FakeSelfSignups

    @Autowired lateinit var signupListener: SelfSignupListener

    protected fun putPage(
        who: Member,
        body: Map<String, Any?>,
        ifMatch: String? = null,
    ): Answer =
        read(
            mvc
                .put("/v1/public-page") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** The tokenless read of the page at [slug]. */
    protected fun publicPage(slug: String): Answer = read(mvc.get("/v1/public/firms/$slug").andReturn().response)

    /** A firm's open page with [services] and the given settings; answers the page. V47: the firm says who it is first. */
    protected fun openPage(
        who: Member,
        services: List<String>,
        extra: Map<String, Any?> = emptyMap(),
    ): Answer {
        if (get("firm-legal-details", who).body!!["version"].asInt() == 0) check(putDetails(who, details()).status == 200)
        val page = mapOf("enabled" to true, "slug" to slugFor(who.firm), "serviceIds" to services, "privacyUrl" to PRIVACY_URL)
        val body = page + extra
        return putPage(who, body).also { check(it.status == 200) { "page not saved: ${it.body}" } }
    }

    protected fun slugFor(firm: String): String = "firm-" + firm.take(8)

    /** `PUT /v1/firm-legal-details`. */
    protected fun putDetails(
        who: Member,
        body: Map<String, Any?>,
        ifMatch: String? = null,
    ): Answer =
        read(
            mvc
                .put("/v1/firm-legal-details") {
                    header("Authorization", "Bearer ${who.token}")
                    if (ifMatch != null) header("If-Match", ifMatch)
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    /** Complete, made-up legal details of a firm that is not registered for VAT. */
    protected fun details(): Map<String, Any?> =
        mapOf(
            "name" to "Example Ledger OOD",
            "seat" to "Exampletown",
            "address" to "1 Example Street, Exampletown",
            "phone" to "+359 2 000 0000",
            "email" to "office@example.test",
            "registerEntry" to "Example Register 000000000",
            "vatRegistered" to false,
        )

    /** The body of an open page without services: its address and the firm's privacy information (V47). */
    protected fun plainPage(firm: String): Map<String, Any?> =
        mapOf("enabled" to true, "slug" to slugFor(firm), "privacyUrl" to PRIVACY_URL)

    /** A live catalogue service with a default fee. */
    protected fun pricedService(
        who: Member,
        key: String,
        amount: String = "120.00",
    ): Answer =
        create(
            "services",
            who,
            mapOf("key" to key, "name" to "Example service $key", "recurrence" to "yearly", "defaultFee" to fee(amount)),
        ).also { check(it.status == 201) }

    /** identity knows a sign-up for [firm]; returns its id. */
    protected fun knownSignup(
        firm: String,
        account: String = someone(),
        newsConsent: Boolean? = null,
    ): UUID {
        val signup = UUID.randomUUID()
        selfSignups.known[signup] =
            SelfSignupDetails(
                signup,
                UUID.fromString(account),
                UUID.fromString(firm),
                "person-${signup.toString().take(6)}@example.test",
                "Example Person",
                newsConsent,
                null,
            )
        return signup
    }

    /** identity's `identity.firm.self_signup_verified.v1` for [signup], handed to the listener as the consumer would. */
    protected fun verified(
        firm: String,
        signup: UUID,
    ) {
        val payload =
            mapOf(
                "schemaVersion" to 1,
                "eventId" to someone(),
                "occurredAt" to FIXED_INSTANT.toString(),
                "firmId" to firm,
                "signupId" to signup.toString(),
                "userId" to someone(),
            )
        signupListener.onVerified(Event(SelfSignupListener.SUBJECT, json.writeValueAsBytes(payload), someone(), 1))
    }

    protected fun selfSignupRow(
        firm: String,
        signup: UUID,
    ): Map<String, Any?>? =
        inFirm(firm) {
            jdbc
                .sql("select status, client_id, lead_id, contact_id, portal_access_id from self_signup where signup_id = ?")
                .param(signup)
                .query { rs, _ ->
                    mapOf(
                        "status" to rs.getString("status"),
                        "clientId" to rs.getString("client_id"),
                        "leadId" to rs.getString("lead_id"),
                        "contactId" to rs.getString("contact_id"),
                        "portalAccessId" to rs.getString("portal_access_id"),
                    )
                }.optional()
                .orElse(null)
        }

    /** `notify.requested` payloads of [key] in [firm], oldest first. */
    protected fun notices(
        firm: String,
        key: String,
    ): List<JsonNode> =
        jdbc
            .sql(
                "select payload::text from outbox_event where subject = 'notify.requested' and payload ->> 'eventKey' = ? " +
                    "and payload ->> 'firmId' = ? order by created_at, id",
            ).params(key, firm)
            .query(String::class.java)
            .list()
            .map { json.readTree(it) }

    protected fun portalGet(
        path: String,
        token: String?,
    ): Answer =
        read(
            mvc
                .get("/v1/portal/$path") { if (token != null) header("Authorization", "Bearer $token") }
                .andReturn()
                .response,
        )

    protected fun portalPost(
        path: String,
        token: String?,
        body: Map<String, Any?>,
    ): Answer =
        read(
            mvc
                .post("/v1/portal/$path") {
                    if (token != null) header("Authorization", "Bearer $token")
                    contentType = MediaType.APPLICATION_JSON
                    content = json.writeValueAsString(body)
                }.andReturn()
                .response,
        )

    private companion object {
        const val PRIVACY_URL = "https://ledger.example.test/privacy"
    }
}
