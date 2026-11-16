package bg.taxfiller.notification

import bg.taxfiller.notification.model.TemplateLocale
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test

class TemplateRendererTest {
    private val renderer = RealTemplates.renderer
    private val repo = RealTemplates.repository

    @Test
    fun `html values are escaped and text values are not`() {
        val out =
            renderer.render(
                repo.find("welcome")!!,
                TemplateLocale.EN,
                mapOf(
                    "first_name" to "O'Brien <b>",
                    "link" to "https://localhost/a?x=1&y=2",
                ),
            )
        out.html shouldContain "O&#39;Brien &lt;b&gt;"
        out.html shouldContain "href=\"https://localhost/a?x=1&amp;y=2\""
        out.text shouldContain "O'Brien <b>"
        out.text shouldContain "https://localhost/a?x=1&y=2"
    }

    @Test
    fun `the text version carries the link in plain text and the layout footer`() {
        val out = renderer.render(repo.find("verify_email")!!, TemplateLocale.BG, mapOf("link" to "https://localhost/v?token=t"))
        out.text shouldContain "https://localhost/v?token=t"
        out.text shouldContain "Не отговаряй на този имейл"
        out.subject shouldBe "Потвърдете имейла си"
    }

    @Test
    fun `the page is readable with images off`() {
        val out = renderer.render(repo.find("verify_email")!!, TemplateLocale.EN, mapOf("link" to "https://localhost/v"))
        out.html shouldNotContain "<img"
        out.html shouldNotContain "background-image"
        // the address is printed next to the button for clients that strip links or buttons
        Regex("https://localhost/v").findAll(out.html).count() shouldBe 2
    }
}
