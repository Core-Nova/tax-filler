package bg.taxfiller.engine.config

import bg.taxfiller.security.authz.CataloguePolicyDecider
import bg.taxfiller.security.authz.PolicyDecider
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * The shared decision function, wired like in every service. The pack endpoints need none (see `EngineAccess`); the
 * pack registry's admin endpoints declare `admin.rulepacks.publish` (CY07) and are enforced with it.
 */
@Configuration
class AuthzConfig {
    @Bean
    fun policyDecider(): PolicyDecider = CataloguePolicyDecider()
}
