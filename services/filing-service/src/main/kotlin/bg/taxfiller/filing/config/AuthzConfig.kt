package bg.taxfiller.filing.config

import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** The shared decision function (permission catalogue); libs/web builds the guard and the `@Requires` check on it. */
@Configuration
class AuthzConfig {
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()
}
