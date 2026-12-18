package bg.taxfiller.messaging

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

class NatsCredentialsTest {
    @Test
    fun `reads the user and password from the environment`() {
        val env = mapOf("NATS_USER" to "filing-service", "NATS_PASSWORD" to "fake-password-1")
        NatsCredentials.fromEnvironment(env::get) shouldBe NatsCredentials("filing-service", "fake-password-1")
    }

    @Test
    fun `blank or missing values mean an anonymous connection`() {
        val env = mapOf("NATS_USER" to " ", "NATS_PASSWORD" to "")
        NatsCredentials.fromEnvironment(env::get) shouldBe NatsCredentials.NONE
        NatsCredentials.fromEnvironment { null } shouldBe NatsCredentials.NONE
    }

    @Test
    fun `a user connects with its password and its own reply inbox`() {
        val options = Bus.options("nats://localhost:4222", "test", NatsCredentials("work-service", "fake-password-2"))
        String(options.usernameChars) shouldBe "work-service"
        String(options.passwordChars) shouldBe "fake-password-2"
        options.inboxPrefix shouldBe "_INBOX.work-service."
    }

    @Test
    fun `without a user the defaults stay`() {
        val options = Bus.options("nats://localhost:4222", "test", NatsCredentials.NONE)
        options.usernameChars shouldBe null
        options.inboxPrefix shouldBe "_INBOX."
    }

    @Test
    fun `the password never shows in toString`() {
        NatsCredentials("bff", "fake-password-3").toString() shouldNotContain "fake-password-3"
    }
}
