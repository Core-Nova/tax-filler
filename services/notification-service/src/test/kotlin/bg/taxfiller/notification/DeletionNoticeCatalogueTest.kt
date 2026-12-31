package bg.taxfiller.notification

import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.TemplateLocale
import bg.taxfiller.notification.repository.ClasspathCatalogueRepository
import bg.taxfiller.notification.service.NoticeRenderer
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.springframework.core.io.DefaultResourceLoader

/** V48: the notices to the other partners about a deletion, and the `always` they are sent with. */
class DeletionNoticeCatalogueTest {
    private val catalogue = ClasspathCatalogueRepository(DefaultResourceLoader(), CatalogueYamlMapper()).catalogue()

    @Test
    fun `the notices about a deletion say neither who nor what, in both languages, and have no placeholder`() {
        val renderer = NoticeRenderer()
        DELETION_KEYS.forEach { key ->
            val entry = catalogue.find(key)!!
            entry.audience shouldBe Audience.MEMBER
            entry.defaults.mapKeys { it.key.code } shouldBe mapOf("in_app" to true, "push" to false, "email" to true)
            entry.linkRefs() shouldBe emptyList()
            TemplateLocale.entries.forEach { locale ->
                val out = renderer.render(catalogue, entry, locale, emptyMap())
                assertNeutral(out.title)
                assertNeutral(out.body)
            }
        }
    }

    @Test
    fun `always goes only with locked`() {
        val open =
            "home: {member: /firm, contact: /portal, account: /account}\nbutton: {bg: a, en: b}\nnotices:\n  x.y:\n    audience: member\n" +
                "    always: true\n    label: {bg: a, en: b}\n    channels: {email: true}\n    link: /firm\n" +
                "    bg: {title: a, body: b}\n    en: {title: a, body: b}\n"
        assertThrows<IllegalArgumentException> { CatalogueYamlMapper().catalogue(open) }
    }

    /** No number, no placeholder and no word for a client. */
    private fun assertNeutral(text: String) {
        text.any { it.isDigit() || it == '{' } shouldBe false
        listOf("клиент", "client").forEach { word -> text.contains(word, ignoreCase = true) shouldBe false }
    }

    companion object {
        val DELETION_KEYS = setOf("firm.deletion_requested", "firm.deletion_confirmed", "firm.deletion_cancelled")
    }
}
