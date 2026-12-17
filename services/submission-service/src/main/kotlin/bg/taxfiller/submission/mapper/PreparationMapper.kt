package bg.taxfiller.submission.mapper

import bg.taxfiller.submission.client.ChannelOfferSource
import bg.taxfiller.submission.dto.PreparationListResponse
import bg.taxfiller.submission.dto.PreparationResponse
import bg.taxfiller.submission.entity.PreparationEntity
import bg.taxfiller.submission.model.Preparation
import com.fasterxml.jackson.databind.ObjectMapper
import org.springframework.stereotype.Component

/**
 * Entity <-> model <-> DTO. The only place that parses or writes the snapshot text. The filing channels of a response
 * come from the country adapter through [channels] (CY16).
 */
@Component
class PreparationMapper(
    private val json: ObjectMapper,
    private val channels: ChannelOfferSource,
) {
    fun toModel(entity: PreparationEntity): Preparation =
        Preparation(
            id = entity.id,
            caseId = entity.caseId,
            caseVersion = entity.caseVersion,
            taxYear = entity.taxYear,
            currency = entity.currency,
            rulePackVersion = entity.rulePackVersion,
            taxpayerSub = entity.taxpayerSub,
            preparedBy = entity.preparedBy,
            createdAt = entity.createdAt,
            snapshot = json.readTree(entity.snapshot),
            snapshotSha256 = entity.snapshotSha256,
            rulePackChecksum = entity.rulePackChecksum,
        )

    fun toEntity(
        model: Preparation,
        idempotencyKey: String?,
    ): PreparationEntity =
        PreparationEntity(
            id = model.id,
            caseId = model.caseId,
            caseVersion = model.caseVersion,
            taxYear = model.taxYear,
            currency = model.currency,
            rulePackVersion = model.rulePackVersion,
            taxpayerSub = model.taxpayerSub,
            preparedBy = model.preparedBy,
            idempotencyKey = idempotencyKey,
            snapshot = json.writeValueAsString(model.snapshot),
            snapshotSha256 = model.snapshotSha256,
            createdAt = model.createdAt,
            rulePackChecksum = model.rulePackChecksum,
        )

    fun toResponse(model: Preparation): PreparationResponse {
        val offer = channels.offerFor(model)
        return PreparationResponse(
            id = model.id,
            caseId = model.caseId,
            taxYear = model.taxYear,
            currency = model.currency,
            caseVersion = model.caseVersion,
            rulePackVersion = model.rulePackVersion,
            rulePackChecksum = model.rulePackChecksum,
            status = STATUS_PREPARED,
            createdAt = model.createdAt,
            createdBy = model.preparedBy,
            channels = offer.channels,
            electronicOnly = offer.electronicOnly,
            electronicOnlyReason = offer.restrictionReason.takeIf { offer.electronicOnly },
        )
    }

    fun toResponse(models: List<Preparation>): PreparationListResponse = PreparationListResponse(models.map(::toResponse))

    companion object {
        /** The only state of this slice. */
        const val STATUS_PREPARED = "prepared"
    }
}
