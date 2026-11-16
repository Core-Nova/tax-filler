package bg.taxfiller.identity

import bg.taxfiller.identity.model.Base32
import bg.taxfiller.identity.model.CodeOutcome
import bg.taxfiller.identity.model.Totp
import bg.taxfiller.identity.service.RecoveryCodes
import bg.taxfiller.identity.service.SecondFactorService
import bg.taxfiller.identity.service.TotpEnrolmentService
import io.kotest.matchers.collections.shouldHaveSize
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.Duration
import java.util.UUID

class SecondFactorTest : IdentityTestBase() {
    @Autowired lateinit var enrolment: TotpEnrolmentService

    @Autowired lateinit var secondFactor: SecondFactorService

    private fun codeNow(secret: String) = Totp.code(Base32.decode(secret), Totp.stepAt(clock.instant()))

    /** An account with an active second factor; returns its id, secret and recovery codes. */
    private fun enrolled(): Triple<UUID, String, List<String>> {
        val (id, _) = createUser()
        val secret = enrolment.begin(id).secret
        val activation = secondFactor.activate(id, codeNow(secret))
        activation.outcome shouldBe CodeOutcome.OK
        // the activation code is spent: move to the next step before signing in with the authenticator
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        return Triple(id, secret, activation.recoveryCodes)
    }

    @Test
    fun `enrolment gives a secret and an otpauth uri, and the same secret until it is confirmed`() {
        val (id, email) = createUser()
        val first = enrolment.begin(id)
        first.otpauthUri shouldStartWith "otpauth://totp/TaxFiller:"
        first.otpauthUri shouldContain "secret=${first.secret}"
        first.otpauthUri shouldContain "issuer=TaxFiller"
        first.otpauthUri shouldContain "digits=6"
        first.otpauthUri shouldContain "period=30"
        first.otpauthUri shouldContain email.replace("@", "%40")
        enrolment.begin(id).secret shouldBe first.secret
        // stored encrypted, not as typed
        jdbc
            .sql("select secret_cipher from user_totp where user_id = ?")
            .param(id)
            .query(String::class.java)
            .single() shouldNotContain first.secret
        secondFactor.status(id).enabled shouldBe false
    }

    @Test
    fun `a wrong first code does not activate, the right one does and returns ten recovery codes`() {
        val (id, _) = createUser()
        val secret = enrolment.begin(id).secret
        secondFactor.activate(id, "000000").outcome shouldBe CodeOutcome.INVALID
        secondFactor.status(id).enabled shouldBe false
        val result = secondFactor.activate(id, codeNow(secret))
        result.outcome shouldBe CodeOutcome.OK
        result.recoveryCodes shouldHaveSize RecoveryCodes.COUNT
        secondFactor.status(id).enabled shouldBe true
        secondFactor.status(id).recoveryCodesLeft shouldBe RecoveryCodes.COUNT
        runCatching { enrolment.begin(id) }.isFailure shouldBe true
    }

    @Test
    fun `recovery codes are stored as argon2id hashes`() {
        val (id, _, codes) = enrolled()
        val hashes =
            jdbc
                .sql("select code_hash from recovery_code where user_id = ?")
                .param(id)
                .query(String::class.java)
                .list()
        hashes shouldHaveSize 10
        hashes.forEach { it shouldContain "\$argon2id\$" }
        codes.forEach { code -> hashes.none { it.contains(code.replace("-", "")) } shouldBe true }
    }

    @Test
    fun `a code from the current step and one step back or ahead is accepted`() {
        val (id, secret, _) = enrolled()
        val step = Totp.stepAt(clock.instant())
        // one step ahead of the clock still passes the window
        secondFactor.verify(id, Totp.code(Base32.decode(secret), step + 1)) shouldBe CodeOutcome.OK
    }

    @Test
    fun `a code two steps old is refused and so is one from the future`() {
        val (id, secret, _) = enrolled()
        val step = Totp.stepAt(clock.instant())
        secondFactor.verify(id, Totp.code(Base32.decode(secret), step - 2)) shouldBe CodeOutcome.INVALID
        secondFactor.verify(id, Totp.code(Base32.decode(secret), step + 2)) shouldBe CodeOutcome.INVALID
    }

    @Test
    fun `a code cannot be used twice, nor can an older one after a newer`() {
        val (id, secret, _) = enrolled()
        val step = Totp.stepAt(clock.instant())
        val key = Base32.decode(secret)
        secondFactor.verify(id, Totp.code(key, step)) shouldBe CodeOutcome.OK
        secondFactor.verify(id, Totp.code(key, step)) shouldBe CodeOutcome.INVALID
        secondFactor.verify(id, Totp.code(key, step - 1)) shouldBe CodeOutcome.INVALID
        // the next step works again
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        secondFactor.verify(id, Totp.code(key, step + 1)) shouldBe CodeOutcome.OK
    }

    @Test
    fun `a recovery code works once and is accepted without the dash and in capitals`() {
        val (id, _, codes) = enrolled()
        secondFactor.verify(id, codes[0].uppercase().replace("-", " ")) shouldBe CodeOutcome.OK
        secondFactor.verify(id, codes[0]) shouldBe CodeOutcome.INVALID
        secondFactor.verify(id, codes[1]) shouldBe CodeOutcome.OK
        secondFactor.status(id).recoveryCodesLeft shouldBe 8
    }

    @Test
    fun `regenerating recovery codes needs a fresh code and retires the old ones`() {
        val (id, secret, old) = enrolled()
        secondFactor.regenerateRecoveryCodes(id, "123456").outcome shouldBe CodeOutcome.INVALID
        val fresh = secondFactor.regenerateRecoveryCodes(id, codeNow(secret))
        fresh.outcome shouldBe CodeOutcome.OK
        secondFactor.verify(id, old[0]) shouldBe CodeOutcome.INVALID
        secondFactor.verify(id, fresh.recoveryCodes[0]) shouldBe CodeOutcome.OK
    }

    @Test
    fun `five wrong codes lock code checks for five minutes, even for the right code`() {
        val (id, secret, _) = enrolled()
        repeat(5) { secondFactor.verify(id, "00000$it") shouldBe CodeOutcome.INVALID }
        secondFactor.verify(id, codeNow(secret)) shouldBe CodeOutcome.LOCKED
        clock.advance(Duration.ofMinutes(4))
        secondFactor.verify(id, codeNow(secret)) shouldBe CodeOutcome.LOCKED
        clock.advance(Duration.ofMinutes(2))
        secondFactor.verify(id, codeNow(secret)) shouldBe CodeOutcome.OK
    }

    @Test
    fun `a right code resets the count of wrong ones`() {
        val (id, secret, _) = enrolled()
        repeat(4) { secondFactor.verify(id, "11111$it") shouldBe CodeOutcome.INVALID }
        secondFactor.verify(id, codeNow(secret)) shouldBe CodeOutcome.OK
        repeat(4) { secondFactor.verify(id, "22222$it") shouldBe CodeOutcome.INVALID }
        clock.advance(Duration.ofSeconds(Totp.STEP_SECONDS))
        secondFactor.verify(id, codeNow(secret)) shouldBe CodeOutcome.OK
    }

    @Test
    fun `an account without a second factor never verifies`() {
        val (id, _) = createUser()
        secondFactor.verify(id, "123456") shouldBe CodeOutcome.INVALID
        secondFactor.verify(id, "abcde-fghjk") shouldBe CodeOutcome.INVALID
    }
}
