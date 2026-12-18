package bg.taxfiller.contracts

import bg.taxfiller.contracts.taxengine.Deadlines
import bg.taxfiller.contracts.taxengine.GetDeadlinesEndpoint
import bg.taxfiller.contracts.taxengine.GetPackHeaderEndpoint
import bg.taxfiller.contracts.taxengine.PackHeader
import bg.taxfiller.contracts.work.ListJobsEndpoint
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.registerKotlinModule
import io.kotest.matchers.shouldBe
import io.kotest.matchers.string.shouldContain
import org.junit.jupiter.api.Test
import org.springframework.http.converter.json.MappingJackson2HttpMessageConverter
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.setup.MockMvcBuilders
import org.springframework.web.bind.annotation.RestController
import java.time.LocalDate

/**
 * C17: a controller that implements a generated endpoint and declares nothing itself is served on the contract's route,
 * with the contract's parameter binding and data class.
 */
class GeneratedServersTest {
    /** No mapping, no parameter annotation: all of it comes from [GetPackHeaderEndpoint]. */
    @RestController
    class PackHeaders : GetPackHeaderEndpoint {
        override fun getPackHeader(
            country: String,
            year: Int,
        ): PackHeader = PackHeader(country, year, "1.0.0", "abc", "EUR", listOf("bg"), LocalDate.of(year + 1, 4, 30))
    }

    private val mapper =
        ObjectMapper()
            .registerKotlinModule()
            .registerModule(JavaTimeModule())
            .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)

    private val mvc: MockMvc =
        MockMvcBuilders
            .standaloneSetup(PackHeaders())
            .setMessageConverters(MappingJackson2HttpMessageConverter(mapper))
            .build()

    @Test
    fun `the route, the path variables and the answer come from the interface`() {
        val body =
            mvc
                .get("/BG/2026/pack")
                .andExpect { status { isOk() } }
                .andReturn()
                .response.contentAsString
        val header = mapper.readValue(body, PackHeader::class.java)
        header.country shouldBe "BG"
        header.taxYear shouldBe 2026
        header.filingDeadline shouldBe LocalDate.of(2027, 4, 30)
    }

    @Test
    fun `a path variable of the wrong type is refused before the controller runs`() {
        mvc.get("/BG/not-a-year/pack").andExpect { status { isBadRequest() } }
    }

    @Test
    fun `server and clients share the contract's data classes`() {
        // Deadlines is generated in libs/contract-clients (filing-service calls it); the endpoint answers the same class.
        GetDeadlinesEndpoint::class.java.methods
            .single()
            .returnType shouldBe Deadlines::class.java
    }

    @Test
    fun `query and header parameters keep their contract names`() {
        val text =
            ListJobsEndpoint::class.java.methods
                .single()
                .parameterAnnotations
                .flatten()
                .joinToString()
        text shouldContain "cursor"
        text shouldContain "limit"
    }
}
