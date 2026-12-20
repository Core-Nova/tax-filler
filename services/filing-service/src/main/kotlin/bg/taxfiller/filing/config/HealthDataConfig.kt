package bg.taxfiller.filing.config

import bg.taxfiller.filing.event.ConsentDecidedConsumer
import bg.taxfiller.filing.event.ConsentDecidedListener
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.model.HealthDataKeys
import bg.taxfiller.filing.service.HealthConsentService
import bg.taxfiller.messaging.ConsumerRunner
import bg.taxfiller.messaging.ConsumerSettings
import bg.taxfiller.messaging.IdentityEvents
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * `taxfiller.filing.health-data.*` (V13): per country (ISO 3166-1 alpha-2) the questionnaire answers and computation
 * details that are health data, and the values that say "none". Configuration until the rule packs mark them.
 */
@ConfigurationProperties("taxfiller.filing.health-data")
data class HealthDataProperties(
    val countries: Map<String, Country> = emptyMap(),
) {
    data class Country(
        val answers: Set<String> = emptySet(),
        val details: Set<String> = emptySet(),
        val freeValues: Set<String> = emptySet(),
    )
}

/**
 * Wiring of the health-data consent (V13): the keys per country, and the durable consumer of `user.consent_decided` on
 * the IDENTITY stream (off when `taxfiller.filing.consumer-enabled` is false, as in tests).
 */
@Configuration
@EnableConfigurationProperties(HealthDataProperties::class)
class HealthDataConfig {
    @Bean
    fun healthDataCatalogue(props: HealthDataProperties): HealthDataCatalogue {
        val byCountry =
            props.countries.entries.associate { (country, c) ->
                require(country.matches(COUNTRY)) { "health-data countries are ISO 3166-1 alpha-2 codes" }
                country to HealthDataKeys(c.answers, c.details, c.freeValues)
            }
        return HealthDataCatalogue { byCountry[it] ?: HealthDataKeys() }
    }

    @Bean
    fun consentDecidedListener(
        json: ObjectMapper,
        service: HealthConsentService,
    ): ConsentDecidedListener = ConsentDecidedListener(json, service)

    @Bean
    fun consentDecidedConsumer(
        props: FilingProperties,
        listener: ConsentDecidedListener,
    ): ConsentDecidedConsumer =
        ConsentDecidedConsumer(
            props.consumerEnabled,
            ConsumerRunner(
                props.natsUrl,
                "filing-service-consent",
                IdentityEvents.streamSpec,
                ConsumerSettings(IdentityEvents.STREAM, "${props.consumerPrefix}-consent-decided", CONSENT_DECIDED),
                listener::onEvent,
            ),
        )

    private companion object {
        val COUNTRY = Regex("^[A-Z]{2}$")

        /** identity-service's subject (contracts/asyncapi/events.yaml `userConsentDecided`). */
        const val CONSENT_DECIDED = "user.consent_decided"
    }
}
