package bg.taxfiller.identity.config

import bg.taxfiller.identity.event.EmailCommandChannel
import bg.taxfiller.identity.event.NotifyEmailChangeNotifier
import bg.taxfiller.identity.event.NotifySecurityNotifier
import bg.taxfiller.identity.service.EmailChangeMail
import bg.taxfiller.identity.service.EmailChangeNotifier
import bg.taxfiller.identity.service.SecurityNotifier
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

@Configuration
class SecurityNoticeConfig {
    @Bean
    fun securityNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): SecurityNotifier = NotifySecurityNotifier(channel, props)

    @Bean
    fun emailChangeNotifier(
        @Qualifier("outboxEmailChannel") channel: EmailCommandChannel,
        props: IdentityProperties,
    ): EmailChangeNotifier = NotifyEmailChangeNotifier(channel, props)

    @Bean
    fun emailChangeMail(
        confirmations: EmailChangeNotifier,
        notices: SecurityNotifier,
    ): EmailChangeMail = EmailChangeMail(confirmations, notices)
}
