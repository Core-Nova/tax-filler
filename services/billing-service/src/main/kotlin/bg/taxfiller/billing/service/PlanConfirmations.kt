package bg.taxfiller.billing.service

import bg.taxfiller.billing.model.PlanCaller
import bg.taxfiller.billing.model.PlanConfirmation
import bg.taxfiller.billing.model.PlanConfirmationStore
import bg.taxfiller.billing.model.PlanErasureStore
import bg.taxfiller.billing.model.PlanOffer
import bg.taxfiller.billing.model.PlanPurchase
import bg.taxfiller.web.NotFoundException
import java.util.UUID

/**
 * The stored confirmations of the contracts (V42): written with the purchase, in its transaction, and read by the account
 * holder as often as they like, unchanged. A purchase made before confirmations were stored has none (404).
 */
class PlanConfirmations(
    private val store: PlanConfirmationStore,
    private val erasures: PlanErasureStore,
    private val writer: PlanConfirmationWriter,
    private val transactions: FirmTransactions,
) {
    /** 404 when account [holderId] was deleted: its last access token may still live for minutes, but it buys nothing. */
    fun requireAccount(holderId: UUID) {
        if (erasures.erased(holderId)) throw NotFoundException()
    }

    /** In the purchase's transaction: the confirmation of [purchase] as [offer] was sold. */
    fun store(
        purchase: PlanPurchase,
        offer: PlanOffer,
    ) = store.insert(writer.write(purchase, offer))

    fun of(
        caller: PlanCaller,
        purchaseId: UUID,
    ): PlanConfirmation = transactions.inFirm(caller.holderId) { store.find(caller.holderId, purchaseId) } ?: throw NotFoundException()
}
