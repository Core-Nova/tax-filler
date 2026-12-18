package bg.taxfiller.identity.config

import bg.taxfiller.identity.mapper.LegalVersionsMapper
import bg.taxfiller.identity.model.LegalCatalogue
import bg.taxfiller.identity.model.LoadedLegalCatalogue
import bg.taxfiller.identity.repository.LegalDocumentRepository
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration

/**
 * Loads the packaged legal documents once at start (V05). Every document listed in docs/legal/versions.yaml must exist in
 * every language, or the service does not start: a version that is recorded with a consent is always one it can serve.
 */
@Configuration
class LegalConfig {
    @Bean
    fun legalCatalogue(repository: LegalDocumentRepository): LegalCatalogue {
        val versions = LegalVersionsMapper.parse(repository.versions())
        val texts =
            versions.documents
                .flatMap { doc -> versions.languages.map { lang -> (doc.key to lang) to repository.markdown(doc.file, lang) } }
                .associate { (key, markdown) -> key to (markdown ?: error("legal document ${key.first} has no ${key.second} text")) }
        return LoadedLegalCatalogue(versions.languages, versions.documents, texts)
    }
}
