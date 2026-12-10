package bg.taxfiller.insights

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class InsightsApplication

fun main(args: Array<String>) {
    runApplication<InsightsApplication>(*args)
}
