package bg.taxfiller.conversation

import bg.taxfiller.conversation.mapper.MimeMailParser
import bg.taxfiller.conversation.model.MimeLimits
import bg.taxfiller.conversation.model.PayloadTooLargeException
import bg.taxfiller.conversation.model.ValidationFailedException
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.collections.shouldBeEmpty
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import java.nio.charset.Charset
import java.util.Base64

/**
 * The raw MIME parser (AF14) on synthetic messages only: made-up addresses on example.test, invented text. Charsets,
 * nesting, HTML, limits and hostile headers.
 */
class MimeMailParserTest {
    private val limits = MimeLimits(64_000, 20, 4, 2, 2_000, 5_000, 2_000)
    private val parser = MimeMailParser(limits)

    private fun raw(text: String): ByteArray = text.replace("\n", "\r\n").toByteArray(Charsets.ISO_8859_1)

    private fun b64(
        text: String,
        charset: String,
    ): String = Base64.getEncoder().encodeToString(text.toByteArray(Charset.forName(charset)))

    @Test
    fun `a plain UTF-8 message gives its sender, recipients, subject, text and ids`() {
        val mail =
            parser.parse(
                raw(
                    """
                    From: Example Sender <Sender@Example.test>
                    To: office@mail.taxfiller.localhost, other@example.test
                    Cc: copy@example.test
                    Subject: =?UTF-8?B?${b64("Справка за 2026", "UTF-8")}?=
                    Message-ID: <abc.123@example.test>
                    In-Reply-To: <out-1@mail.taxfiller.localhost>
                    References: <first@example.test> <out-1@mail.taxfiller.localhost>
                    Date: Fri, 18 Dec 2026 10:00:00 +0200
                    MIME-Version: 1.0
                    Content-Type: text/plain; charset=UTF-8
                    Content-Transfer-Encoding: base64

                    ${b64("Здравейте, изпращам документите.", "UTF-8")}
                    """.trimIndent(),
                ),
            )
        mail.from shouldBe "sender@example.test"
        mail.to shouldBe listOf("office@mail.taxfiller.localhost", "other@example.test")
        mail.cc shouldBe listOf("copy@example.test")
        mail.subject shouldBe "Справка за 2026"
        mail.text shouldBe "Здравейте, изпращам документите."
        mail.messageId shouldBe "<abc.123@example.test>"
        mail.inReplyTo shouldBe "<out-1@mail.taxfiller.localhost>"
        mail.references shouldBe listOf("<first@example.test>", "<out-1@mail.taxfiller.localhost>")
        mail.sentAt.toString() shouldBe "2026-12-18T08:00:00Z"
    }

    @Test
    fun `windows-1251 and KOI8-R text and encoded words are decoded`() {
        val cp1251 =
            parser.parse(
                raw(
                    """
                    From: a@example.test
                    To: office@mail.taxfiller.localhost
                    Subject: =?KOI8-R?B?${b64("Фактура", "KOI8-R")}?=
                    Content-Type: text/plain; charset=windows-1251
                    Content-Transfer-Encoding: base64

                    ${b64("Приложено е извлечението.", "windows-1251")}
                    """.trimIndent(),
                ),
            )
        cp1251.subject shouldBe "Фактура"
        cp1251.text shouldBe "Приложено е извлечението."
        val koi =
            parser.parse(
                raw(
                    """
                    From: a@example.test
                    To: office@mail.taxfiller.localhost
                    Content-Type: text/plain; charset="koi8-r"
                    Content-Transfer-Encoding: base64

                    ${b64("Добър ден", "KOI8-R")}
                    """.trimIndent(),
                ),
            )
        koi.text shouldBe "Добър ден"
        MimeMailParser.charsetOf("x-unknown-charset") shouldBe Charsets.UTF_8
    }

    @Test
    fun `nested multipart prefers the plain part and keeps attachments with safe names`() {
        val mail =
            parser.parse(
                raw(
                    """
                    From: a@example.test
                    To: office@mail.taxfiller.localhost
                    Subject: Example
                    MIME-Version: 1.0
                    Content-Type: multipart/mixed; boundary="outer"

                    --outer
                    Content-Type: multipart/alternative; boundary="inner"

                    --inner
                    Content-Type: text/plain; charset=UTF-8

                    Plain text part
                    --inner
                    Content-Type: text/html; charset=UTF-8

                    <p>HTML part</p>
                    --inner--
                    --outer
                    Content-Type: application/pdf; name="../../etc/statement.pdf"
                    Content-Disposition: attachment; filename="../../etc/statement.pdf"
                    Content-Transfer-Encoding: base64

                    ${Base64.getEncoder().encodeToString("%PDF-1.4 example".toByteArray())}
                    --outer--
                    """.trimIndent(),
                ),
            )
        mail.text shouldBe "Plain text part"
        mail.attachments.size shouldBe 1
        mail.attachments[0].filename shouldBe "statement.pdf"
        mail.attachments[0].mimeType shouldBe "application/pdf"
        String(mail.attachments[0].bytes) shouldBe "%PDF-1.4 example"
    }

    @Test
    fun `an HTML-only message is reduced to text without scripts`() {
        val mail =
            parser.parse(
                raw(
                    """
                    From: a@example.test
                    To: office@mail.taxfiller.localhost
                    Content-Type: text/html; charset=UTF-8

                    <html><head><style>p{}</style></head><body><script>alert(1)</script><p>Hello&nbsp;there</p><p>Second &amp; last</p></body></html>
                    """.trimIndent(),
                ),
            )
        mail.text shouldBe "Hello there\nSecond & last"
    }

    @Test
    fun `too many or too large attachments are skipped and counted`() {
        val part = { name: String, size: Int ->
            """
            --b
            Content-Type: application/octet-stream
            Content-Disposition: attachment; filename="$name"
            Content-Transfer-Encoding: base64

            ${Base64.getEncoder().encodeToString(ByteArray(size) { 1 })}
            """.trimIndent()
        }
        val body =
            listOf(part("a.bin", 10), part("big.bin", 3_000), part("b.bin", 10), part("c.bin", 10)).joinToString("\n")
        val mail =
            parser.parse(
                raw(
                    "From: a@example.test\nTo: office@mail.taxfiller.localhost\nContent-Type: multipart/mixed; boundary=\"b\"\n\n" +
                        "--b\nContent-Type: text/plain\n\nText\n$body\n--b--\n",
                ),
            )
        mail.attachments.map { it.filename } shouldBe listOf("a.bin", "b.bin")
        mail.skippedAttachments shouldBe 2
    }

    @Test
    fun `an oversized message is 413 and a deeply nested one is refused`() {
        shouldThrow<PayloadTooLargeException> { parser.parse(ByteArray(64_001) { 'a'.code.toByte() }) }
        val nested = StringBuilder("From: a@example.test\nTo: office@mail.taxfiller.localhost\n")
        (0..6).forEach { nested.append("Content-Type: multipart/mixed; boundary=\"b$it\"\n\n--b$it\n") }
        nested.append("Content-Type: text/plain\n\nDeep\n")
        (6 downTo 0).forEach { nested.append("--b$it--\n") }
        val refused = shouldThrow<ValidationFailedException> { parser.parse(raw(nested.toString())) }
        refused.message!! shouldNotContain "Deep"
    }

    @Test
    fun `hostile headers lose control characters and anything but message ids`() {
        val mail =
            parser.parse(
                raw(
                    """
                    From: a@example.test
                    To: office@mail.taxfiller.localhost
                    Subject: =?UTF-8?Q?Hello=0D=0ABcc:_victim@example.test?=
                    Message-ID: not-an-id
                    References: <ok@example.test>${"\t"}garbage <x y@bad> <second@example.test>
                    Content-Type: text/plain

                    Body
                    """.trimIndent(),
                ),
            )
        mail.subject!! shouldNotContain "\n"
        mail.subject!! shouldNotContain "\r"
        mail.messageId shouldBe null
        mail.references shouldBe listOf("<ok@example.test>", "<second@example.test>")
    }

    @Test
    fun `a message without a sender address is refused`() {
        val refused =
            shouldThrow<ValidationFailedException> {
                parser.parse(raw("To: office@mail.taxfiller.localhost\nSubject: x\n\nBody\n"))
            }
        refused.message!! shouldNotContain "office"
        parser
            .parse(raw("From: a@example.test\nTo: office@mail.taxfiller.localhost\n\n\n"))
            .attachments
            .shouldBeEmpty()
    }
}
