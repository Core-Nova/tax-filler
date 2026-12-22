package bg.taxfiller.filing.service

import bg.taxfiller.filing.model.PortalAccessChange
import bg.taxfiller.filing.repository.PortalContactRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

/**
 * Keeps filing-service's copy of practice-service's portal access (AF57, `practice.portal.access_changed.v1`): which
 * account is an active contact of which client group of which firm. Ids only; an older event never replaces a newer one.
 */
@Service
class PortalContactService(
    private val contacts: PortalContactRepository,
) {
    @Transactional
    fun apply(change: PortalAccessChange): Boolean = contacts.apply(change)
}
