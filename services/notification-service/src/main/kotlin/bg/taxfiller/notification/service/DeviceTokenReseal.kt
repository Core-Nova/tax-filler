package bg.taxfiller.notification.service

import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.notification.crypto.TokenCipherException
import bg.taxfiller.notification.entity.SealedDeviceToken
import bg.taxfiller.notification.model.SealedToken
import bg.taxfiller.notification.model.TokenCipher
import bg.taxfiller.notification.model.TokenKeyUnavailableException
import bg.taxfiller.notification.repository.DeviceTokenRepository
import bg.taxfiller.notification.repository.DeviceTokenResealRepository
import bg.taxfiller.security.rotation.ResealOutcome
import bg.taxfiller.security.rotation.ResealSource

/**
 * Moves device tokens to the active token key (P07): opened with the key the row names, sealed again with the active
 * one and given the index under the active key, compare-and-set on the stored token. Registration meanwhile finds a
 * device by its index under every key ([TokenCipher.indexes]), so a rotation makes no second row for a device. Should
 * one exist anyway (the same token already under the active key), the row on the old key is the stale copy and is
 * removed, so the device is not pushed to twice. Never logs a token.
 */
class DeviceTokenReseal(
    private val store: DeviceTokenResealRepository,
    private val devices: DeviceTokenRepository,
    private val cipher: TokenCipher,
    private val tx: TransactionRunner,
) : ResealSource<SealedDeviceToken> {
    override val name = "device_token"

    override fun due(
        activeKeyId: String,
        after: SealedDeviceToken?,
        limit: Int,
    ): List<SealedDeviceToken> = store.due(activeKeyId, after, limit)

    override fun usage(): Map<String, Long> = store.usage()

    override fun reseal(
        row: SealedDeviceToken,
        activeKeyId: String,
    ): ResealOutcome {
        if (row.keyId == activeKeyId) return ResealOutcome.CHANGED
        val token =
            try {
                cipher.open(SealedToken(row.keyId, row.tokenSealed), row.id.toString())
            } catch (_: TokenCipherException) {
                return ResealOutcome.UNREADABLE
            } catch (_: TokenKeyUnavailableException) {
                return ResealOutcome.UNREADABLE
            }
        val sealed = cipher.seal(token, row.id.toString())
        val index = cipher.index(token)
        return tx.inTransaction {
            val twin = devices.findByIndex(index)
            when {
                twin != null && twin.id != row.id -> ResealOutcome.RESEALED.also { devices.deleteAll(listOf(row.id)) }
                store.replace(row, sealed.keyId, sealed.payload, index) -> ResealOutcome.RESEALED
                else -> ResealOutcome.CHANGED
            }
        }
    }
}
