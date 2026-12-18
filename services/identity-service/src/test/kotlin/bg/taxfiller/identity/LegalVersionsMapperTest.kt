package bg.taxfiller.identity

import bg.taxfiller.identity.mapper.LegalVersionsMapper
import io.kotest.assertions.throwables.shouldThrow
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import java.time.LocalDate

/** V05: docs/legal/versions.yaml is read strictly; a bad file stops the start instead of serving a wrong version. */
class LegalVersionsMapperTest {
    @Test
    fun `reads languages, documents in file order, and a quoted or unquoted effective date`() {
        val parsed =
            LegalVersionsMapper.parse(
                """
                languages: [bg, en]
                documents:
                  terms: { file: terms-of-service, version: 2027-01, effective: 2027-02-01 }
                  privacy: { file: privacy-notice, version: '3', effective: '2027-03-01' }
                  cookies: { file: cookie-notice, version: draft, effective: null }
                """.trimIndent(),
            )
        parsed.languages shouldBe listOf("bg", "en")
        parsed.documents.map { it.key } shouldBe listOf("terms", "privacy", "cookies")
        parsed.documents.map { it.version } shouldBe listOf("2027-01", "3", "draft")
        parsed.documents.map { it.effective } shouldBe listOf(LocalDate.of(2027, 2, 1), LocalDate.of(2027, 3, 1), null)
    }

    @Test
    fun `a document without a version or file, a bad key or no languages is refused`() {
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse("languages: [bg]\ndocuments:\n  terms: { file: terms }") }
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse("languages: [bg]\ndocuments:\n  terms: { version: '1' }") }
        shouldThrow<IllegalArgumentException> {
            LegalVersionsMapper.parse("languages: [bg]\ndocuments:\n  Terms: { file: terms, version: '1' }")
        }
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse("languages: []\ndocuments: {}") }
    }
}
