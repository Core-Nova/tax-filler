package bg.taxfiller.engine.mapper

import bg.taxfiller.engine.dto.JurisdictionDto
import bg.taxfiller.engine.dto.JurisdictionRefDto
import bg.taxfiller.engine.dto.JurisdictionsResponse
import bg.taxfiller.engine.dto.PackChangeDto
import bg.taxfiller.engine.dto.PackRegistryResponse
import bg.taxfiller.engine.dto.RegisteredPackDto
import bg.taxfiller.engine.dto.ReleasedVersionDto
import bg.taxfiller.engine.model.JurisdictionListing
import bg.taxfiller.engine.model.OpenJurisdiction
import bg.taxfiller.engine.model.PackChange
import bg.taxfiller.engine.model.PackStatus
import bg.taxfiller.engine.model.RegisteredPack
import bg.taxfiller.engine.model.RegistryView
import bg.taxfiller.engine.model.ReleasedVersion
import bg.taxfiller.engine.model.StatusRequest
import bg.taxfiller.web.ProblemException
import org.springframework.http.HttpStatus
import java.time.Instant

/** The pack registry's models in the response shapes of contracts/openapi/tax-engine.yaml (CY07). */
object RegistryMapper {
    fun jurisdictions(listing: JurisdictionListing): JurisdictionsResponse =
        JurisdictionsResponse(
            jurisdictions = listing.jurisdictions.map(::jurisdiction),
            default = listing.default?.let { JurisdictionRefDto(it.pack.key.country.value, it.pack.key.taxYear) },
        )

    fun registry(view: RegistryView): PackRegistryResponse {
        val byId = view.packs.associateBy { it.id }
        return PackRegistryResponse(
            packs = view.packs.map { pack(it, view) },
            changes = view.changes.mapNotNull { change -> byId[change.packId]?.let { change(change, it) } },
            released = view.released.map(::released),
        )
    }

    fun change(
        change: PackChange,
        pack: RegisteredPack,
    ) = PackChangeDto(
        id = change.id.toString(),
        packId = change.packId.toString(),
        country = pack.key.country.value,
        taxYear = pack.key.taxYear,
        packVersion = pack.packVersion,
        kind = change.kind.code,
        fromStatus = change.fromStatus.code,
        toStatus = change.toStatus.code,
        opensAt = change.opensAt,
        closesAt = change.closesAt,
        requestedBy = change.requestedBy,
        requestedAt = change.requestedAt,
        state = change.state.code,
        decidedBy = change.decidedBy,
        decidedAt = change.decidedAt,
    )

    /** A status named in a request; an unknown one is 400 `pack_status_invalid`. */
    fun statusRequest(
        status: String,
        opensAt: Instant?,
        closesAt: Instant?,
    ): StatusRequest {
        val parsed = PackStatus.of(status) ?: throw ProblemException(HttpStatus.BAD_REQUEST, STATUS_INVALID, "Unknown status")
        return StatusRequest(parsed, opensAt, closesAt)
    }

    private fun jurisdiction(open: OpenJurisdiction) =
        JurisdictionDto(
            country = open.pack.key.country.value,
            taxYear = open.pack.key.taxYear,
            packVersion = open.pack.packVersion,
            packChecksum = open.pack.checksum,
            status = open.status.code,
            currency = open.currency,
            languages = open.languages,
            filingDeadline = open.filingDeadline,
            opensAt = open.pack.opensAt,
            closesAt = open.pack.closesAt,
        )

    private fun pack(
        pack: RegisteredPack,
        view: RegistryView,
    ): RegisteredPackDto {
        val effective = pack.effectiveStatus(view.now)
        return RegisteredPackDto(
            id = pack.id.toString(),
            country = pack.key.country.value,
            taxYear = pack.key.taxYear,
            packVersion = pack.packVersion,
            checksum = pack.checksum,
            status = pack.status.code,
            effectiveStatus = effective.code,
            served = view.imageVersions[pack.key] == pack.packVersion && effective.served,
            source = pack.source.code,
            opensAt = pack.opensAt,
            closesAt = pack.closesAt,
            createdAt = pack.createdAt,
            statusChangedAt = pack.statusChangedAt,
            publishedBy = pack.publishedBy,
            publishedAt = pack.publishedAt,
            approvedBy = pack.approvedBy,
            approvedAt = pack.approvedAt,
        )
    }

    private fun released(version: ReleasedVersion) =
        ReleasedVersionDto(version.key.country.value, version.key.taxYear, version.packVersion, version.checksum)

    private const val STATUS_INVALID = "pack_status_invalid"
}
