package bg.taxfiller.testing

import bg.taxfiller.jurisdictions.xt.XtAdapterPart
import com.tngtech.archunit.core.importer.ClassFileImporter
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test

/** A service class that names an adapter class directly: what the rule forbids. */
class ServiceNamingAnAdapter {
    fun rate(): Int = XtAdapterPart().rate()
}

/** A service class that knows no adapter. */
class ServiceKnowingNoAdapter {
    fun rate(): Int = RATE

    private companion object {
        const val RATE = 10
    }
}

class JurisdictionBoundaryTest {
    @Test
    fun `a service class naming an adapter class fails the rule`() {
        val classes = ClassFileImporter().importClasses(ServiceNamingAnAdapter::class.java, XtAdapterPart::class.java)

        val error = shouldThrow<AssertionError> { jurisdictionApiOnlyRule().check(classes) }

        error.message shouldContain "ServiceNamingAnAdapter"
        error.message shouldContain "bg.taxfiller.jurisdictions.xt.XtAdapterPart"
    }

    @Test
    fun `classes that know no adapter, and adapters using themselves, pass`() {
        val classes =
            ClassFileImporter().importClasses(
                ServiceKnowingNoAdapter::class.java,
                XtAdapterPart::class.java,
                XtAdapterPart.Helper::class.java,
            )

        jurisdictionApiOnlyRule().check(classes)
    }
}
