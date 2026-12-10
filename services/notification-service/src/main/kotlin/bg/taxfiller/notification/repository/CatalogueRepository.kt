package bg.taxfiller.notification.repository

import bg.taxfiller.notification.mapper.CatalogueYamlMapper
import bg.taxfiller.notification.model.Catalogue
import org.springframework.core.io.ResourceLoader

/** The notification catalogue: data shipped with the service, read once at startup. */
fun interface CatalogueRepository {
    fun catalogue(): Catalogue
}

/** Reads `classpath:catalogue/notifications.yaml` (the service's `catalogue/` folder); a broken file stops startup. */
class ClasspathCatalogueRepository(
    resources: ResourceLoader,
    mapper: CatalogueYamlMapper,
    location: String = "classpath:catalogue/notifications.yaml",
) : CatalogueRepository {
    private val catalogue: Catalogue =
        resources.getResource(location).let { resource ->
            check(resource.exists()) { "notification catalogue missing: $location" }
            mapper.catalogue(resource.inputStream.use { String(it.readBytes(), Charsets.UTF_8) })
        }

    override fun catalogue(): Catalogue = catalogue
}
