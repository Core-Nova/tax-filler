package bg.taxfiller.admin

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class AdminApplication

@Suppress("SpreadOperator") // Spring takes the arguments as a vararg; one copy at process start
fun main(args: Array<String>) {
    runApplication<AdminApplication>(*args)
}
