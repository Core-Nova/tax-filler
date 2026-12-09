package bg.taxfiller.conversation

import org.springframework.boot.autoconfigure.SpringBootApplication
import org.springframework.boot.runApplication

@SpringBootApplication
class ConversationApplication

fun main(args: Array<String>) {
    runApplication<ConversationApplication>(*args)
}
