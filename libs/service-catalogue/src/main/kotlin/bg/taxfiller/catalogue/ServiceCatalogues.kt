package bg.taxfiller.catalogue

import java.io.InputStream

/** The service catalogue of each country a deployment knows. */
fun interface ServiceCatalogues {
    /** The catalogue of [country] (ISO 3166-1 alpha-2, upper case), or null when there is none. */
    fun of(country: String): ServiceCatalogueData?
}

/** A catalogue file that cannot be used: the service does not start with it. */
class InvalidCatalogueException(
    message: String,
) : IllegalStateException(message)

/** [ServiceCatalogues] from `service-catalogue/<CC>.yaml` on the class path, read and checked once per country ([CountryFiles]). */
class ClasspathServiceCatalogues(
    open: (String) -> InputStream? = { ClasspathServiceCatalogues::class.java.getResourceAsStream(it) },
) : ServiceCatalogues {
    private val files = CountryFiles("service-catalogue", ServiceCatalogueData::class.java, CatalogueCheck::problems, open)

    override fun of(country: String): ServiceCatalogueData? = files.of(country)
}
