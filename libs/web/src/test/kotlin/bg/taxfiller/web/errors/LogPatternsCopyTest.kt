package bg.taxfiller.web.errors

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.nio.file.Files
import java.nio.file.Path

/**
 * OP01c: the pattern list this library ships is the log pipeline's (deploy/platform/monitoring/log-patterns.json). When
 * this fails, run `.\gradlew.bat :libs:web:syncLogPatterns` and commit the copy.
 */
class LogPatternsCopyTest {
    private fun text(bytes: ByteArray) = String(bytes, Charsets.UTF_8).replace("\r\n", "\n")

    @Test
    fun `the shipped copy equals the source of the log pipeline`() {
        val root = Path.of(System.getProperty("repo.root") ?: error("repo.root is set by the build"))
        val source = text(Files.readAllBytes(root.resolve("deploy/platform/monitoring/log-patterns.json")))
        val shipped =
            LogPatterns::class.java.classLoader
                .getResourceAsStream(LogPatterns.RESOURCE)!!
                .use { text(it.readAllBytes()) }
        assertEquals(source, shipped, "libs/web ships a stale copy: run .\\gradlew.bat :libs:web:syncLogPatterns")
        assertTrue(LogPatterns.fromClasspath().map { it.kind }.containsAll(listOf("token", "bearer", "iban", "email", "egn")))
    }
}
