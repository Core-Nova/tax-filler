package bg.taxfiller.notification.repository

import bg.taxfiller.notification.mapper.TextTemplateYamlMapper
import bg.taxfiller.notification.model.TextTemplates
import org.springframework.core.io.ResourceLoader

/** Reads `classpath:catalogue/texts.yaml` (AF21, the service's `catalogue/` folder) once; a broken file stops startup. */
class ClasspathTextTemplateRepository(
    resources: ResourceLoader,
    mapper: TextTemplateYamlMapper,
    location: String = "classpath:catalogue/texts.yaml",
) {
    private val templates: TextTemplates =
        resources.getResource(location).let { resource ->
            check(resource.exists()) { "text catalogue missing: $location" }
            mapper.templates(resource.inputStream.use { String(it.readBytes(), Charsets.UTF_8) })
        }

    fun templates(): TextTemplates = templates
}
