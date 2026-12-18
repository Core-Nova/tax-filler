package bg.taxfiller.identity

import bg.taxfiller.identity.model.LegalCatalogue
import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.collections.shouldContainExactlyInAnyOrder
import io.kotest.matchers.shouldBe
import io.kotest.matchers.shouldNotBe
import io.kotest.matchers.string.shouldStartWith
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.post
import java.nio.file.Files
import java.nio.file.Path

/**
 * V05: identity serves the legal documents of docs/legal as versioned Markdown at `GET /v1/legal/{document}` (public),
 * in Bulgarian by default or English (`lang`, else `Accept-Language`), with `Legal-Version` and an ETag by version; the
 * version a consent records is the version served.
 */
class LegalDocumentsTest : IdentityTestBase() {
    @Autowired lateinit var legal: LegalCatalogue

    private val documents = listOf("terms", "privacy", "cookies", "accountant-terms", "data-processing-addendum")

    @Test
    fun `every document is served in both languages, anonymously, as the Markdown of docs-legal`() {
        legal.documents().map { it.key } shouldContainExactly documents
        for (document in legal.documents()) {
            for (lang in listOf("bg", "en")) {
                val response =
                    mvc
                        .get("/v1/legal/${document.key}") { param("lang", lang) }
                        .andExpect {
                            status { isOk() }
                            header { string("Content-Language", lang) }
                            header { string("Legal-Version", document.version) }
                            header { string("ETag", "\"${document.key}-$lang-${document.version}\"") }
                            header { string("Vary", "Accept-Language") }
                            header { doesNotExist("Legal-Effective-Date") }
                        }.andReturn()
                        .response
                response.contentType shouldBe "text/markdown;charset=UTF-8"
                response.getHeader("Cache-Control") shouldBe "max-age=300, must-revalidate, public"
                response.getContentAsString(Charsets.UTF_8) shouldBe Files.readString(docsLegal().resolve("${document.file}.$lang.md"))
            }
        }
    }

    @Test
    fun `the language is lang, else the best Accept-Language match, else Bulgarian`() {
        language(null, null) shouldBe "bg"
        language(null, "en-GB,en;q=0.9,bg;q=0.5") shouldBe "en"
        language(null, "de-DE,de;q=0.9") shouldBe "bg"
        language(null, "not a language list ;;;") shouldBe "bg"
        language("en", "bg") shouldBe "en"
        language("EN", null) shouldBe "en"
    }

    @Test
    fun `an unknown document or language is a 404 problem`() {
        mvc.get("/v1/legal/marketing").andExpect {
            status { isNotFound() }
            content { contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON) }
            jsonPath("$.code") { value("legal_document_not_found") }
        }
        mvc.get("/v1/legal/terms") { param("lang", "de") }.andExpect {
            status { isNotFound() }
            content { contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON) }
            jsonPath("$.code") { value("legal_language_not_found") }
        }
    }

    @Test
    fun `the ETag changes with the language, and a matching If-None-Match answers 304 without a body`() {
        val bg =
            mvc
                .get("/v1/legal/privacy")
                .andReturn()
                .response
                .getHeader("ETag")
        val en =
            mvc
                .get("/v1/legal/privacy") { param("lang", "en") }
                .andReturn()
                .response
                .getHeader("ETag")
        bg shouldNotBe en
        val notModified =
            mvc
                .get("/v1/legal/privacy") { header("If-None-Match", bg!!) }
                .andExpect { status { isNotModified() } }
                .andReturn()
                .response
        notModified.contentAsString shouldBe ""
        mvc.get("/v1/legal/privacy") { header("If-None-Match", en!!) }.andExpect { status { isOk() } }
    }

    @Test
    fun `the version a sign-up consent records is the version served`() {
        val email = newEmail()
        mvc
            .post("/v1/users") {
                contentType = MediaType.APPLICATION_JSON
                content = json.writeValueAsString(mapOf("email" to email, "password" to PASSWORD, "acceptTerms" to true))
            }.andExpect { status { isAccepted() } }
        val recorded =
            jdbc
                .sql("select purpose || '=' || version from consent_record where user_id = ? order by purpose")
                .param(userId(email))
                .query(String::class.java)
                .list()
        val served =
            listOf("privacy", "terms").map { key ->
                "$key=" +
                    mvc
                        .get("/v1/legal/$key")
                        .andReturn()
                        .response
                        .getHeader("Legal-Version")
            }
        recorded shouldBe served
    }

    @Test
    fun `the index lists every document with its version and languages`() {
        mvc.get("/v1/legal").andExpect {
            status { isOk() }
            jsonPath("$.defaultLanguage") { value("bg") }
            jsonPath("$.documents.length()") { value(documents.size) }
            jsonPath("$.documents[0].document") { value("terms") }
            jsonPath("$.documents[0].version") { value(legal.document("terms")!!.version) }
            jsonPath("$.documents[0].languages[0]") { value("bg") }
            jsonPath("$.documents[0].languages[1]") { value("en") }
        }
    }

    @Test
    fun `every legal text in docs-legal is listed in versions yaml, so none is left unpublished`() {
        val files =
            Files.list(docsLegal()).use { paths ->
                paths
                    .map { it.fileName.toString() }
                    .filter { it.endsWith(".bg.md") || it.endsWith(".en.md") }
                    .toList()
            }
        val listed = legal.documents().flatMap { doc -> legal.languages().map { "${doc.file}.$it.md" } }
        files shouldContainExactlyInAnyOrder listed
        legal.languages().first() shouldStartWith "bg"
    }

    /** The `Content-Language` of the terms asked for with [lang] and [accept]. */
    private fun language(
        lang: String?,
        accept: String?,
    ): String? =
        mvc
            .get("/v1/legal/terms") {
                lang?.let { param("lang", it) }
                accept?.let { header("Accept-Language", it) }
            }.andExpect { status { isOk() } }
            .andReturn()
            .response
            .getHeader("Content-Language")

    /** docs/legal, found from the working directory upwards (Gradle runs tests in the module folder). */
    private fun docsLegal(): Path {
        var dir: Path? = Path.of("").toAbsolutePath()
        while (dir != null) {
            val candidate = dir.resolve("docs/legal/versions.yaml")
            if (Files.exists(candidate)) return candidate.parent
            dir = dir.parent
        }
        error("docs/legal/versions.yaml not found above ${Path.of("").toAbsolutePath()}")
    }
}
