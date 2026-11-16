package bg.taxfiller.detekt

import io.gitlab.arturbosch.detekt.test.lint
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class NoLocalFunctionTest {
    @Test
    fun `reports a fun declared inside a function`() {
        val findings =
            NoLocalFunction().lint(
                """
                fun outer(): Int {
                    fun inner() = 1
                    return inner()
                }
                """.trimIndent(),
            )
        assertEquals(1, findings.size)
    }

    @Test
    fun `allows lambdas and member functions`() {
        val findings =
            NoLocalFunction().lint(
                """
                class A {
                    fun member() = listOf(1).map { it + 1 }
                }
                fun top() = listOf(1).filter { it > 0 }
                """.trimIndent(),
            )
        assertEquals(0, findings.size)
    }
}
