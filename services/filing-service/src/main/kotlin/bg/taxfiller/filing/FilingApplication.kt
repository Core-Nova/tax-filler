package bg.taxfiller.filing

import bg.taxfiller.filing.config.FilingProperties
import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.EnableConfigurationProperties

/** filing-service: cases, answers, documents and the return's status; layers in the sub-packages (code guideline 1). */
@SpringBootApplication
@EnableConfigurationProperties(FilingProperties::class)
class FilingApplication

fun main(args: Array<String>) {
    // The overload with an array of sources takes the arguments as one array, so no spread copy is made.
    SpringApplication.run(arrayOf<Class<*>>(FilingApplication::class.java), args)
}
