package bg.taxfiller.billing.config

import bg.taxfiller.billing.model.PlanLanguages
import bg.taxfiller.billing.model.WithdrawalTerms
import bg.taxfiller.billing.service.ConfirmationTexts
import bg.taxfiller.billing.service.ConsentWording
import org.springframework.beans.factory.config.YamlMapFactoryBean
import org.springframework.core.io.ClassPathResource

/**
 * Reads the packaged texts of the contract confirmation (V42, `resources/plans`) and checks that every version of the
 * express request and of the acknowledgement this environment takes has its wording in both languages: without it a
 * confirmation could not repeat what the person agreed to, so with a plan on offer the service does not start.
 */
object PlanConfirmationTexts {
    fun load(
        terms: WithdrawalTerms,
        needed: Boolean,
    ): ConfirmationTexts {
        val factory = YamlMapFactoryBean().apply { setResources(ClassPathResource("plans/consent-texts.yaml")) }
        val wording = factory.getObject().orEmpty()
        val requests = wordingOf(wording["request"])
        val acknowledgements = wordingOf(wording["acknowledgement"])
        val missing =
            missing("request", terms.requestVersions, requests) +
                missing("acknowledgement", terms.acknowledgementVersions, acknowledgements)
        check(!needed || missing.isEmpty()) { "plans/consent-texts.yaml has no text for: ${missing.joinToString("; ")}" }
        return ConfirmationTexts(PlanLanguages.ALL.associateWith(::template), requests, acknowledgements)
    }

    private fun template(language: String): String =
        ClassPathResource(
            "plans/confirmation.$language.txt",
        ).inputStream.use { it.readBytes().toString(Charsets.UTF_8) }.replace("\r\n", "\n")

    private fun missing(
        kind: String,
        versions: Set<String>,
        wording: ConsentWording,
    ): List<String> = versions.filterNot { wording[it]?.keys.orEmpty().containsAll(PlanLanguages.ALL) }.map { "$kind $it" }

    private fun wordingOf(node: Any?): ConsentWording =
        (node as? Map<*, *>).orEmpty().entries.associate { (version, texts) ->
            version.toString() to
                (texts as? Map<*, *>).orEmpty().entries.associate { (language, text) -> language.toString() to text.toString() }
        }
}
