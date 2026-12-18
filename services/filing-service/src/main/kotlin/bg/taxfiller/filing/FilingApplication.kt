package bg.taxfiller.filing

import bg.taxfiller.filing.config.FilingProperties
import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.context.properties.EnableConfigurationProperties
import org.springframework.boot.runApplication

/** filing-service: cases, answers, documents and the return's status; layers in the sub-packages (code guideline 1). */
@SpringBootApplication
@EnableConfigurationProperties(FilingProperties::class)
class FilingApplication

fun main(args: Array<String>) {
    runApplication<FilingApplication>(*args)
}
