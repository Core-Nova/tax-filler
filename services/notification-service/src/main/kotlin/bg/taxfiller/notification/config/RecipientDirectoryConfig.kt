package bg.taxfiller.notification.config

import bg.taxfiller.notification.client.HttpIdentityTransport
import bg.taxfiller.notification.client.HttpRecipientDirectory
import bg.taxfiller.notification.client.IdentityTokenSource
import bg.taxfiller.notification.client.NoRecipientDirectory
import bg.taxfiller.notification.client.RecipientDirectory
import bg.taxfiller.notification.client.ServiceClient
import com.fasterxml.jackson.databind.ObjectMapper
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import java.time.Clock

/** Wires the address lookup of the catalogue path: identity-service when it is configured, else nobody has an address. */
@Configuration
class RecipientDirectoryConfig {
    private val log = LoggerFactory.getLogger(RecipientDirectoryConfig::class.java)

    @Bean
    fun recipientDirectory(
        props: NotificationProperties,
        json: ObjectMapper,
        clock: Clock,
        @Value("\${taxfiller.security.issuer:}") issuer: String,
    ): RecipientDirectory {
        val identity = props.identity
        if (identity.url.isBlank()) return none("NOTIFICATION_IDENTITY_URL")
        val missing = identity.clientSecret.isBlank()
        check(!(issuer.startsWith("https://") && (missing || identity.clientSecret == NotificationProperties.Identity.DEV_CLIENT_SECRET))) {
            "NOTIFICATION_SERVICE_CLIENT_SECRET must be set when the issuer is https"
        }
        if (missing) return none("NOTIFICATION_SERVICE_CLIENT_SECRET")
        val transport = HttpIdentityTransport(identity.url)
        val tokens = IdentityTokenSource(transport, ServiceClient(identity.clientId, identity.clientSecret), json, clock)
        log.info("recipient addresses come from identity-service client={}", identity.clientId)
        return HttpRecipientDirectory(transport, tokens, json, clock)
    }

    private fun none(setting: String): RecipientDirectory {
        log.warn("no recipient directory: {} is empty, so notices by e-mail, SMS and Viber will be skipped as no_address", setting)
        return NoRecipientDirectory()
    }
}
