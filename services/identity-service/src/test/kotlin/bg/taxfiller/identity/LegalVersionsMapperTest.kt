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

    @Test
    fun `V07 a version is material unless it names the earlier versions that still count, and says what changed in every language`() {
        val parsed =
            LegalVersionsMapper.parse(
                """
                languages: [bg, en]
                documents:
                  terms:
                    file: terms-of-service
                    version: 2027-02
                    effective: 2027-03-01
                    material: false
                    still-accepted: [2027-01, draft]
                    changes: { bg: Поправени са печатни грешки., en: Typos were fixed. }
                  privacy: { file: privacy-notice, version: 2027-01, effective: 2027-03-01 }
                """.trimIndent(),
            )
        val (terms, privacy) = parsed.documents
        terms.material shouldBe false
        terms.stillAccepted shouldBe listOf("2027-01", "draft")
        terms.changes shouldBe mapOf("bg" to "Поправени са печатни грешки.", "en" to "Typos were fixed.")
        terms.accepts("2027-01") shouldBe true
        terms.accepts("2026-12") shouldBe false
        privacy.material shouldBe true
        privacy.stillAccepted shouldBe emptyList()
        privacy.changes shouldBe emptyMap()
        privacy.accepts("draft") shouldBe false
    }

    @Test
    fun `V07 material and still-accepted must agree, and changes need every language`() {
        val head = "languages: [bg, en]\ndocuments:\n  terms: { file: terms, version: '2', "
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse(head + "material: false }") }
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse(head + "still-accepted: ['1'] }") }
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse(head + "material: false, still-accepted: ['2'] }") }
        shouldThrow<IllegalArgumentException> { LegalVersionsMapper.parse(head + "changes: { bg: Нещо }  }") }
        shouldThrow<IllegalStateException> { LegalVersionsMapper.parse(head + "material: maybe }") }
    }
}
