package bg.taxfiller.notification

import bg.taxfiller.notification.model.RefusalCode
import bg.taxfiller.notification.model.RefusedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test

class ParamValidatorTest {
    private val validator = RealTemplates.validator
    private val verify = RealTemplates.repository.find("verify_email")!!
    private val welcome = RealTemplates.repository.find("welcome")!!
    private val changed = RealTemplates.repository.find("password_changed")!!

    private fun refusal(block: () -> Unit) = shouldThrow<RefusedException>(block).refusal

    @Test
    fun `accepts the sample params of every template`() {
        RealTemplates.repository.all().forEach { validator.validate(it, it.sampleParams()) }
    }

    @Test
    fun `refuses a param the template does not list`() {
        refusal { validator.validate(verify, mapOf("link" to "https://localhost/x", "amount" to "100")) } shouldBe
            RefusalCode.PARAM_NOT_ALLOWED
    }

    @Test
    fun `refuses a missing param`() {
        refusal { validator.validate(verify, emptyMap()) } shouldBe RefusalCode.PARAM_MISSING
    }

    @Test
    fun `links must be http or https on an allowed host`() {
        listOf(
            "javascript:alert(1)",
            "https://evil.example/verify",
            "https://localhost.evil.example/x",
            "https://user:pw@localhost/x",
            "https://localhost/x y",
            "https://localhost/\"onmouseover=1",
            "ftp://localhost/x",
        ).forEach { refusal { validator.validate(verify, mapOf("link" to it)) } shouldBe RefusalCode.PARAM_INVALID }
    }

    @Test
    fun `accepts a link on an allowed host with a query`() {
        validator.validate(verify, mapOf("link" to "http://localhost:8082/verify-email?token=abc_-1&x=2"))["link"] shouldBe
            "http://localhost:8082/verify-email?token=abc_-1&x=2"
    }

    @Test
    fun `first names are letters only, no markup or line breaks`() {
        listOf("<b>x</b>", "Мария\nBcc: x@y.z", "123", "").forEach {
            refusal { validator.validate(welcome, mapOf("first_name" to it, "link" to "https://localhost/")) } shouldBe
                RefusalCode.PARAM_INVALID
        }
        validator.validate(welcome, mapOf("first_name" to "Мария-Тереза", "link" to "https://localhost/"))["first_name"] shouldBe
            "Мария-Тереза"
    }

    @Test
    fun `dates are ISO in and day month year out`() {
        validator.validate(changed, mapOf("date" to "2026-11-16", "link" to "https://localhost/"))["date"] shouldBe "16.11.2026"
        refusal { validator.validate(changed, mapOf("date" to "yesterday", "link" to "https://localhost/")) } shouldBe
            RefusalCode.PARAM_INVALID
    }
}
