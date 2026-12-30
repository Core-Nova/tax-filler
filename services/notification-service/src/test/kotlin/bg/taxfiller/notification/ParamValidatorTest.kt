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

    private val receipt = RealTemplates.repository.find("plan_withdrawal_received")!!
    private val statement = receipt.params.filterValues { it.group == "statement" }.mapValues { it.value.sample }
    private val received = receipt.params.filterValues { !it.optional }.mapValues { it.value.sample }

    @Test
    fun `the params of a group come together, and one group does not need the other`() {
        validator.validate(receipt, received).keys shouldBe received.keys
        validator.validate(receipt, received + statement).keys shouldBe (received + statement).keys
        validator.validate(receipt, received + ("refund_date" to "2027-01-29"))["refund_date"] shouldBe "29.01.2027"
        statement.keys.forEach { name ->
            refusal { validator.validate(receipt, received + statement - name) } shouldBe RefusalCode.PARAM_MISSING
        }
    }

    @Test
    fun `the statement's kinds take a time, a name, a plan key and an address, and no amount or markup`() {
        val all = received + statement
        val name = "Anne-Marie O'Sample Jr."
        validator.validate(receipt, all + ("consumer_name" to name))["consumer_name"] shouldBe name
        val refused =
            listOf(
                "time" to "24:00",
                "time" to "9:05",
                "consumer_name" to "Проба 100",
                "consumer_name" to "<b>x</b>",
                "consumer_name" to "а".repeat(121),
                "plan" to "Plus 60",
                "email" to "not an address",
                "email" to "a@b\nBcc: c@d",
            )
        refused.forEach { refusal { validator.validate(receipt, all + it) } shouldBe RefusalCode.PARAM_INVALID }
    }
}
