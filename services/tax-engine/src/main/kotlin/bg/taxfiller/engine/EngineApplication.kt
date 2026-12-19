package bg.taxfiller.engine

import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication

/**
 * The tax-engine service. Only the application class lives in this package (W10): HTTP in `controller/`, use cases in
 * `service/`, the pack registry in `repository/`, and the rule-pack loading and interview engine in the domain module
 * `rules/`, which the services use.
 */
@SpringBootApplication
class EngineApplication

fun main(args: Array<String>) {
    // The overload with an array of sources takes the arguments as one array, so no spread copy is made.
    SpringApplication.run(arrayOf<Class<*>>(EngineApplication::class.java), args)
}
