package bg.taxfiller.engine.service

import bg.taxfiller.engine.client.BundleStore
import bg.taxfiller.engine.model.ChangeKind
import bg.taxfiller.engine.model.ChangeState
import bg.taxfiller.engine.model.PackChange
import bg.taxfiller.engine.model.PackFiles
import bg.taxfiller.engine.model.PackSource
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.engine.model.RegistryErrors
import bg.taxfiller.engine.model.RegistryView
import bg.taxfiller.engine.model.ReleasedVersion
import bg.taxfiller.engine.model.StatusRequest
import bg.taxfiller.engine.repository.PackRegistryRepository
import bg.taxfiller.engine.rules.PackBundles
import bg.taxfiller.engine.rules.RulePacks
import bg.taxfiller.jurisdiction.JurisdictionKey
import bg.taxfiller.jurisdiction.JurisdictionRegistry
import bg.taxfiller.web.ConflictException
import bg.taxfiller.web.ForbiddenException
import bg.taxfiller.web.NotFoundException
import bg.taxfiller.web.ProblemException
import org.slf4j.LoggerFactory
import org.springframework.dao.DuplicateKeyException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.time.Clock
import java.time.Instant
import java.util.UUID

/**
 * Publishing and status changes of packs (CY07), staff work behind `admin.rulepacks.publish` (checked by `@Requires`
 * before this service; every call is a decision record). Four eyes: an admin registers a version as a draft and asks
 * for it to open (publish), or asks for another status; nothing changes until a second, different admin approves.
 * The requester may withdraw (reject) their own request. Transitions: draft to open or retired, open to closed or
 * retired, closed to open or retired; retired is final. A version is registered once; its bundle (the pack's files as a
 * zip) is stored in the object store under its checksum before the row is written, so a registered bundle never changes.
 */
@Service
class PackPublishService(
    private val packs: RulePacks,
    private val adapters: JurisdictionRegistry,
    private val repository: PackRegistryRepository,
    private val bundles: BundleStore,
    private val jurisdictions: JurisdictionService,
    private val transactions: TransactionTemplate,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(PackPublishService::class.java)

    fun view(): RegistryView =
        RegistryView(
            packs = repository.all(),
            changes = repository.changes(RECENT_CHANGES),
            released = released(),
            imageVersions = jurisdictions.imageKeys().associateWith { packs.header(it).version },
            now = clock.instant(),
        )

    /** A registered pack; 404 `pack_not_found` when there is none. */
    fun pack(id: UUID): RegisteredPack = repository.find(id) ?: throw NotFoundException(RegistryErrors.PACK_NOT_FOUND)

    /**
     * Released snapshots of the image's packs (`history/<version>/`) that are not registered yet and can be checked: a
     * snapshot from before the pack header (CY02) has no `pack.yaml` and is not offered.
     */
    fun released(): List<ReleasedVersion> =
        jurisdictions.imageKeys().flatMap { key ->
            PackBundles
                .manifest(key)
                .filter { (version, _) -> PackBundles.hasHeader(key, version) && repository.find(key, version) == null }
                .map { (version, checksum) -> ReleasedVersion(key, version, checksum) }
        }

    /** Registers the released snapshot [packVersion] of an image pack as a draft and asks for it to open. */
    fun publishReleased(
        caller: String,
        key: JurisdictionKey,
        packVersion: String,
        dates: StatusRequest,
    ): PackChange {
        val expected = PackBundles.manifest(key)[packVersion] ?: throw NotFoundException(RegistryErrors.VERSION_NOT_RELEASED)
        val files = PackBundles.released(key, packVersion)
        val checksum = PackBundles.checksum(files)
        if (checksum != expected) throw ConflictException(RegistryErrors.CHECKSUM_MISMATCH, "The snapshot does not match its manifest")
        return publish(caller, files, dates)
    }

    /** Registers an uploaded bundle (a zip of the pack's files) as a draft and asks for it to open. */
    fun publishUpload(
        caller: String,
        zip: ByteArray,
        dates: StatusRequest,
    ): PackChange = publish(caller, PackBundles.unzip(zip), dates)

    /**
     * Asks for [request]'s status for a registered pack; a second admin approves it. A pack with only the rules of a month
     * (TX26) has no annual return to open, so it can only be retired.
     */
    fun requestStatus(
        caller: String,
        packId: UUID,
        request: StatusRequest,
    ): PackChange {
        val pack = repository.find(packId) ?: throw NotFoundException(RegistryErrors.PACK_NOT_FOUND)
        if (request.status !in pack.status.next()) {
            throw ConflictException(RegistryErrors.TRANSITION, "${pack.status.code} cannot become ${request.status.code}")
        }
        if (request.status == PackStatus.OPEN && packs.has(pack.key) && packs.monthlyOnly(pack.key)) {
            throw ConflictException(RegistryErrors.TRANSITION, "The pack has only the rules of a month, no annual return to open")
        }
        requireDates(request)
        val kind = if (pack.status == PackStatus.DRAFT && request.status == PackStatus.OPEN) ChangeKind.PUBLISH else ChangeKind.STATUS
        val change = newChange(pack, kind, request, caller)
        transactions.execute { insertChange(change) }
        log.info("pack change {} requested: {} {} to {} by {}", change.id, pack.key, pack.packVersion, request.status.code, caller)
        return change
    }

    /** A second admin approves: the status (and dates) take effect. The requester may not approve their own request. */
    fun approve(
        caller: String,
        changeId: UUID,
    ): PackChange {
        val change = pending(changeId)
        if (change.requestedBy == caller) throw ForbiddenException(RegistryErrors.SECOND_ADMIN_REQUIRED)
        val now = clock.instant()
        transactions.execute {
            if (repository.lockStatus(change.packId) != change.fromStatus) {
                throw ConflictException(RegistryErrors.TRANSITION, "The pack's status changed since the request")
            }
            if (!repository.decide(change.id, ChangeState.APPROVED, caller, now)) throw notPending()
            repository.applyStatus(change.packId, change, caller, now)
        }
        jurisdictions.forget()
        log.info("pack change {} approved by {}: pack now {}", change.id, caller, change.toStatus.code)
        return repository.findChange(change.id) ?: throw NotFoundException(RegistryErrors.CHANGE_NOT_FOUND)
    }

    /** Rejects a pending request; by its requester, this withdraws it. */
    fun reject(
        caller: String,
        changeId: UUID,
    ): PackChange {
        val change = pending(changeId)
        if (!repository.decide(change.id, ChangeState.REJECTED, caller, clock.instant())) throw notPending()
        log.info("pack change {} rejected by {}", change.id, caller)
        return repository.findChange(change.id) ?: throw NotFoundException(RegistryErrors.CHANGE_NOT_FOUND)
    }

    private fun publish(
        caller: String,
        files: PackFiles,
        dates: StatusRequest,
    ): PackChange {
        requireDates(dates)
        val header = PackBundles.header(files)
        val key = header.key
        if (!adapters.supports(key)) {
            throw ProblemException(HttpStatus.UNPROCESSABLE_ENTITY, RegistryErrors.JURISDICTION_NOT_SUPPORTED, "No adapter for $key")
        }
        if (repository.find(key, header.version) != null) throw ConflictException(RegistryErrors.VERSION_EXISTS, "Version registered")
        val checksum = PackBundles.checksum(files)
        val bundleKey = PackBundles.key(key, header.version, checksum)
        bundles.put(bundleKey, PackBundles.zip(files))
        val pack = draft(key, header.version, checksum, bundleKey)
        val change = newChange(pack, ChangeKind.PUBLISH, dates.copy(status = PackStatus.OPEN), caller)
        transactions.execute {
            if (!repository.insertIfAbsent(pack)) throw ConflictException(RegistryErrors.VERSION_EXISTS, "Version registered")
            insertChange(change)
        }
        log.info("pack {} {} registered as draft, publish {} requested by {}", key, header.version, change.id, caller)
        return change
    }

    private fun insertChange(change: PackChange) {
        try {
            repository.insertChange(change)
        } catch (_: DuplicateKeyException) {
            throw ConflictException(RegistryErrors.CHANGE_PENDING, "A change of this pack is waiting for approval")
        }
    }

    private fun pending(changeId: UUID): PackChange {
        val change = repository.findChange(changeId) ?: throw NotFoundException(RegistryErrors.CHANGE_NOT_FOUND)
        if (change.state != ChangeState.PENDING) throw notPending()
        return change
    }

    private fun notPending() = ConflictException(RegistryErrors.NOT_PENDING, "The request was already decided")

    private fun requireDates(request: StatusRequest) {
        val opens = request.opensAt
        val closes = request.closesAt
        if (opens != null && closes != null && !closes.isAfter(opens)) {
            throw ProblemException(HttpStatus.BAD_REQUEST, RegistryErrors.DATES, "closesAt must be after opensAt")
        }
    }

    private fun newChange(
        pack: RegisteredPack,
        kind: ChangeKind,
        request: StatusRequest,
        caller: String,
    ): PackChange {
        val keepDates = request.status != PackStatus.OPEN
        return PackChange(
            id = UUID.randomUUID(),
            packId = pack.id,
            kind = kind,
            fromStatus = pack.status,
            toStatus = request.status,
            opensAt = if (keepDates) pack.opensAt else request.opensAt,
            closesAt = if (keepDates) pack.closesAt else request.closesAt,
            requestedBy = caller,
            requestedAt = clock.instant(),
            state = ChangeState.PENDING,
            decidedBy = null,
            decidedAt = null,
        )
    }

    private fun draft(
        key: JurisdictionKey,
        version: String,
        checksum: String,
        bundleKey: String,
    ): RegisteredPack {
        val now: Instant = clock.instant()
        return RegisteredPack(
            id = UUID.randomUUID(),
            key = key,
            packVersion = version,
            checksum = checksum,
            status = PackStatus.DRAFT,
            opensAt = null,
            closesAt = null,
            source = PackSource.BUNDLE,
            bundleKey = bundleKey,
            createdAt = now,
            statusChangedAt = now,
            publishedBy = null,
            publishedAt = null,
            approvedBy = null,
            approvedAt = null,
        )
    }

    private companion object {
        /** Decided changes shown next to the pending ones. */
        const val RECENT_CHANGES = 50
    }
}
