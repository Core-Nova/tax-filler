package bg.taxfiller.identity

import bg.taxfiller.identity.config.IdentityProperties
import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.EnableConfigurationProperties

@SpringBootApplication
@EnableConfigurationProperties(IdentityProperties::class)
class IdentityApplication

fun main(args: Array<String>) {
    // The overload with an array of sources takes the arguments as one array, so no spread copy is made.
    SpringApplication.run(arrayOf<Class<*>>(IdentityApplication::class.java), args)
}
