package bg.taxfiller.filing.service

import bg.taxfiller.filing.crypto.FieldCipherException
import bg.taxfiller.filing.crypto.TaxpayerKey
import bg.taxfiller.filing.crypto.TaxpayerKeys
import bg.taxfiller.filing.model.FeatureFlags
import bg.taxfiller.filing.repository.StoredTaxpayerKey
import bg.taxfiller.filing.repository.TaxpayerKeyRepository
import bg.taxfiller.messaging.TransactionRunner
import bg.taxfiller.security.envelope.DataKeyWrapper
import bg.taxfiller.security.envelope.EnvelopeException
import bg.taxfiller.security.envelope.TtlCache
import org.slf4j.LoggerFactory
import java.time.Clock
import java.util.UUID

/** The caches of [TaxpayerKeyService]: unwrapped DEKs by taxpayer, and the (fixed) taxpayer of each case. */
class TaxpayerKeyCaches(
    val keys: TtlCache<UUID, TaxpayerKey>,
    val caseTaxpayers: TtlCache<UUID, UUID>,
)

/**
 * The data keys of taxpayers (AC09, envelope encryption): creates a taxpayer's DEK on first use, unwraps it with the KEK
 * ring (cached for a short time), rewraps keys when the active KEK changes, and shreds a key on erasure. New values use
 * the DEK only while flag `privacy.taxpayer_keys` is on for the taxpayer; reading never depends on the flag. Logs ids
 * and counts only; never a key. The shred writes one `audit.crypto` line (taxpayer id, outcome), nothing personal.
 */
class TaxpayerKeyService(
    private val repository: TaxpayerKeyRepository,
    private val wrapper: DataKeyWrapper,
    private val flags: FeatureFlags,
    private val newTransaction: TransactionRunner,
    private val clock: Clock,
    private val caches: TaxpayerKeyCaches,
) : TaxpayerKeys {
    private val log = LoggerFactory.getLogger(TaxpayerKeyService::class.java)
    private val audit = LoggerFactory.getLogger("audit.crypto")

    override fun writeKey(caseId: UUID): TaxpayerKey? {
        // no case (yet) means no taxpayer to hold a key: such a value keeps the service-wide key, as before AC09
        val taxpayerId = taxpayerOrNull(caseId) ?: return null
        if (!flags.enabled(FeatureFlags.TAXPAYER_KEYS, taxpayerId.toString())) return null
        return caches.keys.getOrPut(taxpayerId) { open(repository.find(taxpayerId) ?: create(taxpayerId)) }
    }

    override fun readKey(caseId: UUID): TaxpayerKey {
        val taxpayerId = taxpayerOf(caseId)
        return caches.keys.getOrPut(taxpayerId) {
            open(repository.find(taxpayerId) ?: throw FieldCipherException("the taxpayer has no data key"))
        }
    }

    /** True when [taxpayerId]'s values are written with its DEK now (the flag); for the re-seal job. */
    fun usesDataKey(taxpayerId: UUID): Boolean = flags.enabled(FeatureFlags.TAXPAYER_KEYS, taxpayerId.toString())

    /**
     * Crypto-shred (AC09): destroys the wrapped DEK of [taxpayerId] in the caller's transaction (the erasure's), so every
     * value sealed with it, in this database, a replica or a backup taken after the key's KEK is retired, can no longer
     * be opened. Leaves a tombstone, so no new key is made for the taxpayer later. [reason] is a code (`user_deleted`).
     */
    fun shred(
        taxpayerId: UUID,
        reason: String,
    ): Boolean {
        val destroyed = repository.shred(taxpayerId, clock.instant())
        caches.keys.evict(taxpayerId)
        audit.info("taxpayer data key shredded taxpayer={} reason={} keyDestroyed={}", taxpayerId, reason, destroyed)
        return destroyed
    }

    /** Rewraps up to [limit] keys still wrapped with an older KEK with the active one; returns how many moved. */
    fun rewrapBatch(limit: Int): Int {
        val stale = repository.wrappedWithOtherKek(wrapper.activeKekId, limit)
        var moved = 0
        stale.forEach { row ->
            val old = row.key ?: return@forEach
            val dek =
                try {
                    wrapper.unwrap(old, row.taxpayerId.toString())
                } catch (_: EnvelopeException) {
                    log.warn("data key not rewrapped (its KEK is not configured) kek={}", old.kekId)
                    return@forEach
                }
            if (repository.rewrap(row.taxpayerId, old, wrapper.wrap(dek, row.taxpayerId.toString()), clock.instant())) moved++
        }
        if (moved > 0) log.info("data keys rewrapped count={} kek={}", moved, wrapper.activeKekId)
        return moved
    }

    /** How many keys each KEK wraps (operators check this is empty for a KEK before retiring it). */
    fun keysByKek(): Map<String, Long> = repository.countByKek()

    private fun taxpayerOf(caseId: UUID): UUID = taxpayerOrNull(caseId) ?: throw FieldCipherException("the case is unknown")

    private fun taxpayerOrNull(caseId: UUID): UUID? =
        caches.caseTaxpayers.get(caseId)
            ?: repository.taxpayerOfCase(caseId)?.also { caches.caseTaxpayers.put(caseId, it) }

    /**
     * Makes the taxpayer's first key in its own transaction, so a key is never cached that a rolled-back write would
     * take away again; when two instances race, both use the row that won.
     */
    private fun create(taxpayerId: UUID): StoredTaxpayerKey =
        newTransaction.inTransaction {
            repository.insertIfAbsent(taxpayerId, wrapper.wrap(wrapper.newDataKey(), taxpayerId.toString()), clock.instant())
            repository.find(taxpayerId) ?: error("the data key just stored is missing")
        }

    private fun open(stored: StoredTaxpayerKey): TaxpayerKey {
        val wrapped = stored.key ?: throw FieldCipherException("the taxpayer's data key was shredded")
        return try {
            TaxpayerKey(stored.taxpayerId, wrapper.unwrap(wrapped, stored.taxpayerId.toString()))
        } catch (_: EnvelopeException) {
            throw FieldCipherException("the taxpayer's data key could not be opened")
        }
    }
}
