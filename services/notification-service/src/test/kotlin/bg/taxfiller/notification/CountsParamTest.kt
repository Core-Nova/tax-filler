package bg.taxfiller.notification

import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.model.RefusedException
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import io.kotest.matchers.string.shouldNotContain
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.core.io.DefaultResourceLoader

/** AF20: the `counts` kind of the digest template holds counts and short labels only, and is shown as a list. */
class CountsParamTest {
    private val template = RealTemplates.repository.find("notification_digest")!!
    private val link = "https://app.taxfiller.localhost/firm/today"

    private fun validate(counts: String) = RealTemplates.validator.validate(template, mapOf("counts" to counts, "link" to link))

    @Test
    fun `counts of kinds pass and render as a list in HTML and as lines in text`() {
        val params = validate("2\tJob assigned to you\n10\tYou were mentioned in a comment")
        val mail = RealTemplates.renderer.render(template, TemplateLocale.EN, params)
        mail.html shouldContain "<li style=\"margin:0 0 4px 0;\">Job assigned to you: <strong>2</strong></li>"
        mail.html shouldContain "<strong>10</strong>"
        mail.text shouldContain "- Job assigned to you: 2\n- You were mentioned in a comment: 10"
        mail.text shouldNotContain "{{"
    }

    @Test
    fun `anything but a count and a plain label is refused`() {
        listOf(
            "",
            "two\tJobs",
            "2 Jobs",
            "12345\tJobs",
            "2\t<b>Jobs</b>",
            "2\tJobs\n",
            "2\tJobs\textra",
            "2\t" + "x".repeat(81),
            (1..61).joinToString("\n") { "1\tKind $it" },
            "2\tamount: 15 000 EUR\n-1\tx",
        ).forEach { value -> assertThrows<RefusedException> { validate(value) } }
    }

    @Test
    fun `every label of the catalogue fits the kind, in both languages`() {
        val catalogue = ClasspathCatalogueRepository(DefaultResourceLoader(), CatalogueYamlMapper()).catalogue()
        TemplateLocale.entries.forEach { locale ->
            catalogue.entries.values.forEach { entry ->
                validate("1\t${entry.label.getValue(locale)}") // refused (an exception) when the label does not fit
            }
        }
    }

    @Test
    fun `the digest template says nothing the other templates may not`() {
        template.category.code shouldBe "digest"
        template.params.keys shouldBe setOf("counts", "link")
    }
}
