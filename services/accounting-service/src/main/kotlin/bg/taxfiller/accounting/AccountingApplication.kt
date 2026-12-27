package bg.taxfiller.accounting

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

/** accounting-service: made from templates/spring-service; see README.md and SKILL.md next to build.gradle.kts. */
@SpringBootApplication
class AccountingApplication

@Suppress("SpreadOperator") // Spring takes the arguments as a vararg; one copy at process start
fun main(args: Array<String>) {
    runApplication<AccountingApplication>(*args)
}
