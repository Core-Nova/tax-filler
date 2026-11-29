package bg.taxfiller.engine.config

import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The shared decision function, wired like in every service. No tax-engine endpoint declares a permission today
 * (see `EngineAccess`); a future `@Requires`, such as `admin.rulepacks.publish`, is enforced with it.
 */
@Configuration
class AuthzConfig {
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()
}
