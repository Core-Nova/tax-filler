package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.CodeOutcome
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.SignInService
import bg.taxfiller.identity.service.TotpEnrolmentService
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.post
import java.time.Duration

/** U06, U07: the password, second-factor and new-device notices, asked for once per event and only for the owner. */
class SecurityNoticesTest : IdentityTestBase() {
    @Autowired lateinit var notices: CapturingSecurityNotifier

    @Autowired lateinit var signIns: SignInService

    @Autowired lateinit var enrolment: TotpEnrolmentService

    @Autowired lateinit var secondFactor: SecondFactorService

    @Autowired lateinit var resets: CapturingResetNotifier

    private val chrome = "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/120.0 Safari/537.36"
    private val firefox = "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0"

    @Test
    fun `the first sign-in is silent, a repeat from the same device too, a new device is announced once`() {
        val (id, _) = createUser()
        signIns.completed(id, chrome)
        signIns.completed(id, chrome)
        notices.of(id, "new_sign_in") shouldHaveSize 0
        signIns.completed(id, firefox)
        signIns.completed(id, firefox)
        notices.of(id, "new_sign_in") shouldHaveSize 1
    }

    @Test
    fun `the new-device notice is asked for inside the sign-in's transaction, so its outbox row commits with the device (OP21)`() {
        val (id, _) = createUser()
        signIns.completed(id, chrome)
        signIns.completed(id, firefox)
        notices.newSignInInTransaction[id] shouldBe true
    }

    @Test
    fun `devices of different accounts do not mix`() {
        val (a, _) = createUser()
        val (b, _) = createUser()
        signIns.completed(a, chrome)
        signIns.completed(b, firefox)
        signIns.completed(b, chrome)
        notices.of(a, "new_sign_in") shouldHaveSize 0
        notices.of(b, "new_sign_in") shouldHaveSize 1
    }

    @Test
    fun `a completed password reset tells the owner`() {
        val (id, email) = createUser()
        mvc.post("/v1/password-reset/requests") {
            contentType = MediaType.APPLICATION_JSON
            header("X-Client-Ip", "10.9.8.7")
            content = json.writeValueAsString(mapOf("email" to email))
        }
        mvc
            .post("/v1/password-reset/confirm") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("token" to resets.tokenFor(email), "newPassword" to "a much longer passphrase 42"))
            }.andExpect { status { is2xxSuccessful() } }
        notices.of(id, "password_changed") shouldHaveSize 1
        notices.of(id, "password_changed").single().email shouldBe email
    }

    @Test
    fun `enrolling and replacing recovery codes each tell the owner, a wrong code does not`() {
        val (id, _) = createUser()
        val secret = enrolment.begin(id).secret
        secondFactor.activate(id, "000000").outcome shouldBe CodeOutcome.INVALID
        notices.of(id, "two_factor_changed") shouldHaveSize 0
        val code = Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant()))
        secondFactor.activate(id, code).outcome shouldBe CodeOutcome.OK
        notices.of(id, "two_factor_changed") shouldHaveSize 1
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        secondFactor.regenerateRecoveryCodes(id, "000000").outcome shouldBe CodeOutcome.INVALID
        notices.of(id, "two_factor_changed") shouldHaveSize 1
        secondFactor.regenerateRecoveryCodes(id, Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant()))).outcome shouldBe
            CodeOutcome.OK
        notices.of(id, "two_factor_changed") shouldHaveSize 2
    }
}
