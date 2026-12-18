package bg.taxfiller.identity.repository

import org.springframework.core.io.ClassPathResource
import org.springframework.stereotype.Repository

/**
 * Reads the legal documents packaged at build time (V05): `legal/versions.yaml` and `legal/<file>.<language>.md` on the
 * classpath, copied from docs/legal by the `processResources` task. Nothing is read from the file system at run time.
 */
@Repository
class LegalDocumentRepository {
    /** The text of versions.yaml; fails when the build did not package it. */
    fun versions(): String = read("$BASE/versions.yaml") ?: error("legal/versions.yaml is not on the classpath (docs/legal)")

    /** The Markdown of `<file>.<language>.md`, or null when it is not packaged. */
    fun markdown(
        file: String,
        language: String,
    ): String? = read("$BASE/$file.$language.md")

    private fun read(path: String): String? {
        val resource = ClassPathResource(path)
        if (!resource.exists()) return null
        return resource.inputStream.use { String(it.readAllBytes(), Charsets.UTF_8) }
    }

    private companion object {
        const val BASE = "legal"
    }
}
