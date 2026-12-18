package bg.taxfiller.engine.config

import bg.taxfiller.engine.rules.LocalTextJson
import com.fasterxml.jackson.databind.Module
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/** Spring Boot adds every [Module] bean to its ObjectMapper: pack texts are written as the contract's `LocalText` map. */
@Configuration
class JsonConfig {
    @Bean
    fun localTextModule(): Module = LocalTextJson.module
}
