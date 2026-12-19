package bg.taxfiller.web

import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

class RedactorTest {
    @Test
    fun `masks personal numbers, ibans, emails and tokens`() {
        Redactor.redact("egn 8001010008 saved") shouldBe "egn [personal-number] saved"
        // test-quality: synthetic the published example IBAN of the IBAN registry, a test vector for the redactor
        Redactor.redact("refund to BG80BNBG96611020345678 ok") shouldBe "refund to [iban] ok"
        // test-quality: synthetic the published example IBAN of the IBAN registry, a test vector for the redactor
        Redactor.redact("refund to BG80 BNBG 9661 1020 3456 78 ok") shouldNotContain "9661"
        Redactor.redact("user test.person@example.com signed in") shouldBe "user [email] signed in"
        Redactor.redact("Authorization: Bearer abcDEF123456.xyz") shouldBe "Authorization: Bearer [token]"
        Redactor.redact("jwt eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ1In0.c2lnbmF0dXJl done") shouldBe "jwt [token] done"
    }

    @Test
    fun `leaves ordinary text and other numbers alone`() {
        Redactor.redact("case 42 status filed in 123 ms") shouldBe "case 42 status filed in 123 ms"
        Redactor.redact("amount 12345.67 for tax year 2026") shouldBe "amount 12345.67 for tax year 2026"
        // eleven digits is not a personal number
        Redactor.redact("id 12345678901") shouldBe "id 12345678901"
        Redactor.redact("request 7d9f2c1e-aaaa-bbbb-cccc-1234567890ab") shouldBe "request 7d9f2c1e-aaaa-bbbb-cccc-1234567890ab"
    }
}
