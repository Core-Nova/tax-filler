package bg.taxfiller.compliance

import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication

@SpringBootApplication
class ComplianceApplication

fun main(args: Array<String>) {
    // The overload with an array of sources takes the arguments as one array, so no spread copy is made.
    SpringApplication.run(arrayOf<Class<*>>(ComplianceApplication::class.java), args)
}
