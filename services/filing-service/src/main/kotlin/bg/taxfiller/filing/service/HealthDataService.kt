package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.EngineCaseInput
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.model.HealthDataCatalogue
import bg.taxfiller.filing.model.HealthDataGate
import bg.taxfiller.filing.model.TaxCase
import bg.taxfiller.filing.model.TaxpayerDetails
import bg.taxfiller.filing.repository.HealthConsentRepository
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service

/**
 * V13: disability answers and details of a taxpayer's own case are used and accepted only while the taxpayer's newest
 * `health_data` decision is a consent (Art. 9(2)(a) GDPR). Applies with the flag [FeatureFlags.HEALTH_DATA_CONSENT] on,
 * evaluated for the taxpayer. A case held by an accountant workspace is left alone: there the firm is a controller of
 * its own and needs its own Art. 9(2) basis (data processing addendum 3.3) [verify].
 */
@Service
class HealthDataService(
    private val consents: HealthConsentRepository,
    private val catalogue: HealthDataCatalogue,
    private val flags: FeatureFlags,
) : HealthDataGate {
    override fun checkAnswer(
        case: TaxCase,
        key: String,
        value: Any?,
    ) {
        if (catalogue.of(case.jurisdiction).isHealthAnswer(key, value) && !usable(case)) throw consentRequired()
    }

    override fun checkDetails(
        case: TaxCase,
        details: TaxpayerDetails,
    ) {
        if (catalogue.of(case.jurisdiction).holdsHealthData(details) && !usable(case)) throw consentRequired()
    }

    override fun forEngine(
        case: TaxCase,
        input: EngineCaseInput,
    ): EngineCaseInput {
        if (usable(case)) return input
        val keys = catalogue.of(case.jurisdiction)
        return input.copy(
            answers = input.answers.filterNot { (k, v) -> keys.isHealthAnswer(k, v) },
            details = input.details.filterNot { (k, v) -> keys.isHealthDetail(k, v) },
        )
    }

    /** Whether the case may use health data: the rule is off for it, or the taxpayer's newest decision is a consent. */
    private fun usable(case: TaxCase): Boolean {
        if (case.workspaceId != null) return true
        if (!flags.enabled(FeatureFlags.HEALTH_DATA_CONSENT, case.taxpayerId.toString())) return true
        return consents.find(case.taxpayerId)?.given == true
    }

    private fun consentRequired() =
        ProblemException(HttpStatus.FORBIDDEN, CONSENT_REQUIRED, "Health data needs your separate consent first")

    companion object {
        /** The problem code the client answers by asking for the `health_data` consent (identity-service). */
        const val CONSENT_REQUIRED = "health_consent_required"
    }
}
