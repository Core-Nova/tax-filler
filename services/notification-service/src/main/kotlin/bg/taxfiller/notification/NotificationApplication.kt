package bg.taxfiller.notification

import org.springframework.boot.SpringApplication
import org.springframework.boot.autoconfigure.SpringBootApplication

@SpringBootApplication
class NotificationApplication

fun main(args: Array<String>) {
    // The overload with an array of sources takes the arguments as one array, so no spread copy is made.
    SpringApplication.run(arrayOf<Class<*>>(NotificationApplication::class.java), args)
}
