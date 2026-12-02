package bg.taxfiller.engine

import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.context.annotation.Import
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

@SpringBootTest
@AutoConfigureMockMvc
@Import(EngineTokenConfig::class)
class VersionApiTest {
    @Autowired lateinit var mvc: MockMvc

    @Test
    fun `version needs no token although public-paths is overridden here`() {
        mvc.get("/version").andExpect {
            status { isOk() }
            jsonPath("$.service") { value("tax-engine") }
            jsonPath("$.version") { isNotEmpty() }
            jsonPath("$.commit") { isNotEmpty() }
            jsonPath("$.builtAt") { isNotEmpty() }
        }
    }
}
