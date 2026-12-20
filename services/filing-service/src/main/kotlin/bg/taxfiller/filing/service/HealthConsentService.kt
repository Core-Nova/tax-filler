package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.HealthConsent
import bg.taxfiller.filing.repository.HealthConsentRepository
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * Follows the `health_data` consent of each account (V13): keeps the newest decision, and on a withdrawal deletes the
 * health data of the account's own cases in the same transaction ([HealthDataErasureService]). A decision older than the
 * stored one (an event out of order) changes nothing. Logs carry the account id and the decision, never a value.
 */
@Service
class HealthConsentService(
    private val consents: HealthConsentRepository,
    private val erasure: HealthDataErasureService,
) {
    private val log = LoggerFactory.getLogger(HealthConsentService::class.java)

    @Transactional
    fun apply(consent: HealthConsent) {
        val current = consents.record(consent)
        log.info("health_data consent user={} decision={} current={}", consent.taxpayerId, consent.decision, current)
        if (current && !consent.given) erasure.erase(consent.taxpayerId)
    }
}
