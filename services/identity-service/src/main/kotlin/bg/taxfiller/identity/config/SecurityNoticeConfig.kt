package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.NotifyEmailChangeNotifier
import bg.taxfiller.identity.event.NotifySecurityNotifier
import bg.taxfiller.identity.service.EmailChangeMail
import bg.taxfiller.identity.service.EmailChangeNotifier
import bg.taxfiller.identity.service.SecurityNotifier
import bg.taxfiller.messaging.CommandPublisher
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration
class SecurityNoticeConfig {
    @Bean
    fun securityNotifier(
        @Qualifier("notifyPublisher") publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): SecurityNotifier = NotifySecurityNotifier(publisher, json, props)

    @Bean
    fun emailChangeNotifier(
        @Qualifier("notifyPublisher") publisher: CommandPublisher,
        json: ObjectMapper,
        props: IdentityProperties,
    ): EmailChangeNotifier = NotifyEmailChangeNotifier(publisher, json, props)

    @Bean
    fun emailChangeMail(
        confirmations: EmailChangeNotifier,
        notices: SecurityNotifier,
    ): EmailChangeMail = EmailChangeMail(confirmations, notices)
}
