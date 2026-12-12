package bg.taxfiller.notification.repository

import bg.taxfiller.notification.mapper.TemplateYamlMapper
import bg.taxfiller.notification.model.EmailLayout
import bg.taxfiller.notification.model.EmailTemplate
import bg.taxfiller.notification.model.TemplateBody
import bg.taxfiller.notification.model.TemplateLocale
import org.springframework.core.io.Resource
import org.springframework.core.io.support.ResourcePatternResolver

/**
 * Loads every template folder under `templates/` on the classpath once, at startup. A folder with a
 * missing file stops the service from starting (and fails the build test) instead of failing at send time.
 */
class ClasspathTemplateRepository(
    private val resolver: ResourcePatternResolver,
    private val yaml: TemplateYamlMapper,
    private val root: String = "templates",
) : TemplateRepository {
    private val layout: EmailLayout = loadLayout()
    private val templates: Map<String, EmailTemplate> = loadTemplates()

    override fun find(name: String): EmailTemplate? = templates[name]

    override fun all(): List<EmailTemplate> = templates.values.sortedBy { it.name }

    override fun layout(): EmailLayout = layout

    private fun loadTemplates(): Map<String, EmailTemplate> =
        resolver
            .getResources("classpath*:$root/*/subject.yaml")
            .map { folderName(it) }
            .filter { it != LAYOUT_FOLDER }
            .sorted()
            .associateWith { loadTemplate(it) }

    private fun folderName(subject: Resource): String =
        subject.url.path
            .removeSuffix("/subject.yaml")
            .substringAfterLast('/')

    private fun loadTemplate(name: String): EmailTemplate {
        val subjects = yaml.subjects(name, read("$name/subject.yaml"))
        val params = yaml.params(name, read("$name/params.yaml"))
        val bodies = TemplateLocale.entries.associateWith { TemplateBody(read("$name/${it.code}.html"), read("$name/${it.code}.txt")) }
        val category = yaml.category(name, read("$name/params.yaml"))
        return EmailTemplate(name, subjects, params, bodies, category)
    }

    private fun loadLayout(): EmailLayout =
        EmailLayout(
            html = read("$LAYOUT_FOLDER/layout.html"),
            text = read("$LAYOUT_FOLDER/layout.txt"),
            footers =
                TemplateLocale.entries.associateWith {
                    TemplateBody(read("$LAYOUT_FOLDER/footer.${it.code}.html").trim(), read("$LAYOUT_FOLDER/footer.${it.code}.txt").trim())
                },
            buttonStyle = read("$LAYOUT_FOLDER/button.style").trim(),
        )

    private fun read(path: String): String {
        val resource = resolver.getResource("classpath:$root/$path")
        check(resource.exists()) { "template file missing: $root/$path" }
        return resource.inputStream.use { String(it.readBytes(), Charsets.UTF_8) }
    }

    private companion object {
        const val LAYOUT_FOLDER = "_layout"
    }
}
