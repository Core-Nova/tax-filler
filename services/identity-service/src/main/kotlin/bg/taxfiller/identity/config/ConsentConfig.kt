package bg.taxfiller.identity.config

import bg.taxfiller.identity.IdentityProperties
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.ConsentPurpose
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wires the consent purposes (D15) from `taxfiller.identity.consents.purposes`; no version is written in code paths. */
@Configuration
class ConsentConfig {
    @Bean
    fun consentCatalogue(props: IdentityProperties): ConsentCatalogue {
        val purposes =
            props.consents.purposes
                .map { (key, p) -> ConsentPurpose(key, p.version, p.required, p.withdrawable) }
                .sortedWith(compareBy({ !it.required }, { it.key }))
        require(purposes.all { it.key.matches(KEY) && it.currentVersion.isNotBlank() }) {
            "consent purposes need a lower-case key and a version"
        }
        return ConsentCatalogue { purposes }
    }

    private companion object {
        val KEY = Regex("^[a-z][a-z_]{0,39}$")
    }
}
