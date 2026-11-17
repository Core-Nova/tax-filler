package bg.taxfiller.submission

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class SubmissionApplication

fun main(args: Array<String>) {
    runApplication<SubmissionApplication>(*args)
}
