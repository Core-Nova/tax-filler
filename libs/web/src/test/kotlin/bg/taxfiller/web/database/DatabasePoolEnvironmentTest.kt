package bg.taxfiller.web.database

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import org.springframework.boot.SpringApplication
import org.springframework.core.env.MapPropertySource
import org.springframework.core.env.StandardEnvironment

class DatabasePoolEnvironmentTest {
    private val size = "spring.datasource.hikari.maximum-pool-size"

    /** An environment without the JVM's properties: the build sets a smaller pool for tests. */
    private fun environment(vararg own: Pair<String, Any>): StandardEnvironment {
        val environment = StandardEnvironment()
        environment.propertySources.map { it.name }.forEach { environment.propertySources.remove(it) }
        environment.propertySources.addFirst(MapPropertySource("service", mapOf(*own)))
        DatabasePoolEnvironment().postProcessEnvironment(environment, SpringApplication())
        return environment
    }

    @Test
    fun `a service that says nothing gets the small pool`() {
        val environment = environment()
        assertEquals("5", environment.getProperty(size))
        assertEquals("1", environment.getProperty("spring.datasource.hikari.minimum-idle"))
    }

    @Test
    fun `a service's own size wins`() {
        assertEquals("8", environment(size to "8").getProperty(size))
    }

    @Test
    fun `a handler gives up on a connection long before its event is handed to another copy`() {
        val wait = environment().getProperty("spring.datasource.hikari.connection-timeout", Long::class.java)!!
        assertTrue(wait <= ACK_WAIT_MS / 3, "$wait ms")
    }

    @Test
    fun `Spring Boot finds it in every service`() {
        val files = javaClass.classLoader.getResources("META-INF/spring.factories").toList()
        assertTrue(files.any { DatabasePoolEnvironment::class.java.name in it.readText() })
    }

    private companion object {
        /** `ConsumerSettings.ackWait` of libs/messaging. */
        const val ACK_WAIT_MS = 30_000
    }
}
