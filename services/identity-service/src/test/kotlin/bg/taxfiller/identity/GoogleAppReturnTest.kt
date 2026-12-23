package bg.taxfiller.identity

import bg.taxfiller.identity.service.AccountReauthenticationService
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt
import org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user
import org.springframework.test.web.servlet.delete
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import org.springframework.web.util.UriComponentsBuilder
import java.util.UUID

/**
 * The Google steps opened from the phone app (deletion of an account without a password, linking Google): the system browser
 * comes back to the app's registered redirect URI with the result and the app's own state, never to a web page, and only to
 * a registered app address.
 */
class GoogleAppReturnTest : GoogleTestBase() {
    private fun owner(
        id: UUID,
        sid: String,
    ) = jwt().jwt { it.subject(id.toString()).claim("roles", listOf("TAX_USER")).claim("sid", sid) }

    private fun googleOnly(): Pair<UUID, FakeGoogleUser> {
        val (id, email) = createUser()
        jdbc.sql("update app_user set password_hash = '!' where id = ?").param(id).update()
        val google = FakeGoogleUser(email = email)
        link(id, google.subject)
        return id to google
    }

    private fun body(
        returnTo: String?,
        state: String?,
    ): String = json.writeValueAsString(mapOf("returnTo" to returnTo, "state" to state))

    private fun startDeletion(
        id: UUID,
        sid: String = SID,
        returnTo: String? = APP,
        state: String? = STATE,
    ): String {
        val answer =
            mvc
                .post("/v1/users/me/reauthentication") {
                    with(owner(id, sid))
                    contentType = MediaType.APPLICATION_JSON
                    content = body(returnTo, state)
                }.andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        return json.readTree(answer)["url"].asText()
    }

    private fun query(
        url: String,
        name: String,
    ): String? =
        UriComponentsBuilder
            .fromUriString(url)
            .build()
            .queryParams
            .getFirst(name)

    private fun tickets(id: UUID): Int =
        jdbc
            .sql("select count(*) from account_reauthentication where user_id = ?")
            .param(id)
            .query(Int::class.java)
            .single()

    @Test
    fun `a deletion confirmed with Google from the phone ends at the app's redirect URI with its state`() {
        val (id, google) = googleOnly()
        val url = startDeletion(id)
        query(url, "return_to") shouldBe APP
        query(url, "state") shouldBe STATE
        val browser = Browser()
        val page =
            mvc
                .get(url.substringAfter("8081")) { session = browser.session }
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        page shouldContain """name="return_to" value="$APP""""
        page shouldContain """name="state" value="$STATE""""
        // "cancel" closes the app's browser with a reason instead of opening the web app inside it
        page shouldContain "$APP?deletion=google_cancelled&amp;state=$STATE"
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                session = browser.session
                with(csrf())
                param("ticket", query(url, "ticket")!!)
                param("return_to", APP)
                param("state", STATE)
            }.andExpect { redirectedUrl("/oauth2/authorization/google?purpose=confirm") }
        val toGoogle = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        val back = comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl!!
        back shouldBe "$APP?deletion=reauthenticated&state=$STATE"
        back shouldNotContain google.subject
        mvc
            .delete("/v1/users/me") {
                with(owner(id, SID))
                contentType = MediaType.APPLICATION_JSON
                content = "{}"
            }.andExpect { status { isAccepted() } }
    }

    @Test
    fun `cancelling at Google also goes back to the app, and a later web start goes to the web page again`() {
        val (id, google) = googleOnly()
        val url = startDeletion(id)
        val browser = Browser()
        mvc.post(AccountReauthenticationService.CONFIRM_PATH) {
            session = browser.session
            with(csrf())
            param("ticket", query(url, "ticket")!!)
            param("return_to", APP)
            param("state", STATE)
        }
        val toGoogle = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        comeBack(browser, FakeOidcProvider.deny(toGoogle)).redirectedUrl shouldBe "$APP?deletion=google_cancelled&state=$STATE"

        // the same browser, now started from the web app: no app target is left over
        val web = startDeletion(id, returnTo = null, state = null)
        web shouldNotContain "return_to"
        mvc.post(AccountReauthenticationService.CONFIRM_PATH) {
            session = browser.session
            with(csrf())
            param("ticket", query(web, "ticket")!!)
        }
        val again = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        comeBack(browser, FakeOidcProvider.approve(again, google)).redirectedUrl shouldBe
            "${props.publicBaseUrl}/account/security?deletion=reauthenticated"
    }

    @Test
    fun `only a registered app address with a well-formed state is accepted, before any ticket is made`() {
        val (id, _) = googleOnly()
        val refused =
            listOf(
                // registered for the phone client, but a web address: never an app way back
                "http://localhost:8082/auth/callback" to STATE,
                "taxfiller://auth/other" to STATE,
                "taxfiller://auth/callback?x=1" to STATE,
                "https://evil.example/auth/callback" to STATE,
                APP to null,
                APP to "short",
                APP to "has spaces and is long enough to pass",
                null to STATE,
            )
        refused.forEach { (returnTo, state) ->
            mvc
                .post("/v1/users/me/reauthentication") {
                    with(owner(id, SID))
                    contentType = MediaType.APPLICATION_JSON
                    content = body(returnTo, state)
                }.andExpect {
                    status { isBadRequest() }
                    jsonPath("$.code") { value("invalid_return_to") }
                }
        }
        tickets(id) shouldBe 0
    }

    @Test
    fun `a changed return address on the page is refused and uses nothing up`() {
        val (id, google) = googleOnly()
        val url = startDeletion(id)
        val ticket = query(url, "ticket")!!
        mvc
            .get("/login/google/confirm?ticket=$ticket&return_to=https://evil.example/cb&state=$STATE")
            .andExpect { status { isBadRequest() } }
            .andReturn()
            .response.contentAsString shouldNotContain "evil.example"
        val browser = Browser()
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                session = browser.session
                with(csrf())
                param("ticket", ticket)
                param("return_to", "https://evil.example/cb")
                param("state", STATE)
            }.andExpect { status { isBadRequest() } }
        // the ticket is still open for the real form
        mvc
            .post(AccountReauthenticationService.CONFIRM_PATH) {
                session = browser.session
                with(csrf())
                param("ticket", ticket)
                param("return_to", APP)
                param("state", STATE)
            }.andExpect { status { is3xxRedirection() } }
        val toGoogle = goToGoogle(browser, "?purpose=confirm").redirectedUrl!!
        comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl shouldBe
            "$APP?deletion=reauthenticated&state=$STATE"
    }

    @Test
    fun `linking Google from the phone ends at the app's redirect URI with its state`() {
        val (id, _) = createUser()
        val answer =
            mvc
                .post("/v1/users/me/sign-in-methods/google") {
                    with(owner(id, sessionOf(id)))
                    contentType = MediaType.APPLICATION_JSON
                    content = body(APP, STATE)
                }.andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val url = json.readTree(answer)["url"].asText()
        url shouldContain "/login/google/link?ticket="
        val browser = Browser()
        mvc
            .get(url.substringAfter("8081")) {
                session = browser.session
                with(user(id.toString()))
            }.andExpect { status { isOk() } }
        mvc
            .post("/login/google/link") {
                session = browser.session
                with(user(id.toString()))
                with(csrf())
                param("ticket", query(url, "ticket")!!)
                param("return_to", APP)
                param("state", STATE)
            }.andExpect { redirectedUrl("/oauth2/authorization/google?purpose=link") }
        val toGoogle = goToGoogle(browser, "?purpose=link").redirectedUrl!!
        val google = FakeGoogleUser(email = "other-${UUID.randomUUID()}@example.test")
        comeBack(browser, FakeOidcProvider.approve(toGoogle, google)).redirectedUrl shouldBe "$APP?google=linked&state=$STATE"
        linkedAccount(google.subject) shouldBe id

        val (other, _) = createUser()
        mvc
            .post("/v1/users/me/sign-in-methods/google") {
                with(owner(other, sessionOf(other)))
                contentType = MediaType.APPLICATION_JSON
                content = body("https://evil.example/cb", STATE)
            }.andExpect {
                status { isBadRequest() }
                jsonPath("$.code") { value("invalid_return_to") }
            }
    }

    private companion object {
        const val SID = "session-app-1"
        const val APP = "taxfiller://auth/callback"
        const val STATE = "s7Hk2mQx9Lr4Tz8Vb1Nc5Wd3"
    }
}
