package bg.taxfiller.compliance.mapper

import bg.taxfiller.compliance.dto.TrainingEntryData
import bg.taxfiller.compliance.dto.TrainingEntryDto
import bg.taxfiller.compliance.dto.TrainingListParams
import bg.taxfiller.compliance.dto.TrainingPage
import bg.taxfiller.compliance.model.NewTrainingEntry
import bg.taxfiller.compliance.model.RecordQuery
import bg.taxfiller.compliance.model.TrainingEntry
import bg.taxfiller.compliance.model.TrainingFilter
import bg.taxfiller.compliance.model.TrainingPageView

/** Model ↔ DTO of the training log. */
class TrainingDtoMapper {
    /** A validated body (bean validation ran first, so the required fields are there). */
    fun newEntry(body: TrainingEntryData): NewTrainingEntry =
        NewTrainingEntry(body.memberId!!, body.trainedOn!!, body.topic!!, body.hours, body.provider)

    fun filter(params: TrainingListParams): TrainingFilter = TrainingFilter(params.member, params.year)

    fun page(params: TrainingListParams): RecordQuery =
        RecordQuery(limit = params.limit ?: RecordQuery.DEFAULT_LIMIT, cursor = params.cursor)

    fun entry(entry: TrainingEntry): TrainingEntryDto =
        TrainingEntryDto(entry.id, entry.memberId, entry.trainedOn, entry.topic, entry.hours, entry.provider, entry.createdAt)

    fun page(view: TrainingPageView): TrainingPage = TrainingPage(view.items.map(::entry), view.nextCursor)
}
