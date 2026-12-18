package bg.taxfiller.filing.config

import bg.taxfiller.filing.client.EngineClient
import bg.taxfiller.filing.client.HttpEngineClient
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Wiring: the tax-engine client the services depend on (as [EngineClient]). */
@Configuration
class EngineClientConfig {
    @Bean
    fun engineClient(props: FilingProperties): EngineClient = HttpEngineClient(props.engineUrl)
}
