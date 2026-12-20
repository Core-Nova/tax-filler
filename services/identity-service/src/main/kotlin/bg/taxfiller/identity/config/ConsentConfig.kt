package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.ConsentEventRecorder
import bg.taxfiller.identity.event.OutboxConsentEventRecorder
import bg.taxfiller.identity.model.ConsentCatalogue
import bg.taxfiller.identity.model.ConsentPurpose
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.messaging.OutboxStore
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * Wires the consent purposes (D15) from `taxfiller.identity.consents.purposes`. A purpose that names a legal document
 * takes that document's version from the legal catalogue (V05, docs/legal/versions.yaml), so a consent records the version
 * GET /v1/legal/{document} serves; no version is written in code paths, and a purpose cannot name both.
 */
@Configuration
class ConsentConfig {
    @Bean
    fun consentCatalogue(
        props: IdentityProperties,
        legal: LegalCatalogue,
    ): ConsentCatalogue {
        val purposes =
            props.consents.purposes
                .map { (key, p) ->
                    ConsentPurpose(key, version(key, p, legal), p.required, p.withdrawable, p.document?.let(legal::document))
                }.sortedWith(compareBy({ !it.required }, { it.key }))
        require(purposes.all { it.key.matches(KEY) && it.currentVersion.isNotBlank() }) {
            "consent purposes need a lower-case key and a version"
        }
        return ConsentCatalogue { purposes }
    }

    /** V13: every consent decision as `user.consent_decided` through identity's outbox, in the deciding transaction. */
    @Bean
    fun consentEventRecorder(
        @Qualifier("identityOutboxStore") outbox: OutboxStore,
        json: ObjectMapper,
    ): ConsentEventRecorder = OutboxConsentEventRecorder(outbox, json)

    private fun version(
        key: String,
        purpose: IdentityProperties.Purpose,
        legal: LegalCatalogue,
    ): String {
        val document = purpose.document ?: return purpose.version.orEmpty()
        require(purpose.version == null) { "consent purpose $key names a legal document; its version comes from docs/legal" }
        return legal.document(document)?.version ?: error("consent purpose $key names an unknown legal document $document")
    }

    private companion object {
        val KEY = Regex("^[a-z][a-z_]{0,39}$")
    }
}
