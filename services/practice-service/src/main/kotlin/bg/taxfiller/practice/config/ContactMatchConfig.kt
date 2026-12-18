package bg.taxfiller.practice.config

import bg.taxfiller.practice.model.FeatureFlags
import bg.taxfiller.practice.repository.ContactMatches
import bg.taxfiller.practice.repository.JdbcContactMatches
import bg.taxfiller.practice.service.ContactMatchService
import bg.taxfiller.practice.service.FirmTransactions
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.jdbc.core.simple.JdbcClient

/** AF14: conversation-service's sender matching (`POST /v1/internal/contact-matches`, scope `contacts:match`). */
@Configuration
class ContactMatchConfig {
    @Bean
    fun contactMatches(
        jdbc: JdbcClient,
        json: ObjectMapper,
    ): ContactMatches = JdbcContactMatches(jdbc, json)

    @Bean
    fun contactMatchService(
        transactions: FirmTransactions,
        matches: ContactMatches,
        flags: FeatureFlags,
    ): ContactMatchService = ContactMatchService(transactions, matches, flags)
}
