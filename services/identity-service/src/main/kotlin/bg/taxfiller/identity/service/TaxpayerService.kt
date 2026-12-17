package bg.taxfiller.identity.service

import bg.taxfiller.identity.model.Taxpayer
import bg.taxfiller.identity.repository.TaxpayerRepository
import bg.taxfiller.web.NotFoundException
import org.springframework.stereotype.Service
import java.util.UUID

/**
 * The taxpayers (AC01). A person's own taxpayer exists from sign-up (V21 gave one to every account that existed); one
 * still missing is created on first use, so [self] always answers for a live account.
 */
@Service
class TaxpayerService(
    private val taxpayers: TaxpayerRepository,
) {
    fun self(userId: UUID): Taxpayer = taxpayers.ensureSelf(userId) ?: throw NotFoundException(TAXPAYER_NOT_FOUND)

    companion object {
        const val TAXPAYER_NOT_FOUND = "taxpayer_not_found"
    }
}
