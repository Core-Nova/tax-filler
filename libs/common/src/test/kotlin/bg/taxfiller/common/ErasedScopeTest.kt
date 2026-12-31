package bg.taxfiller.common

import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.sql.SQLException

class ErasedScopeTest {
    @Test
    fun `the refusal is found under the exceptions of a framework, another database error is none`() {
        val refused = SQLException("refused", ErasedScope.SQL_STATE)
        ErasedScope.causes(refused) shouldBe true
        ErasedScope.causes(IllegalStateException("outer", RuntimeException("middle", refused))) shouldBe true
        ErasedScope.causes(SQLException("duplicate", "23505")) shouldBe false
        ErasedScope.causes(IllegalStateException("no database")) shouldBe false
    }
}
