package bg.taxfiller.practice.mapper

import bg.taxfiller.catalogue.CatalogueText
import bg.taxfiller.catalogue.ServiceCatalogueData
import bg.taxfiller.practice.dto.CatalogueDocumentDto
import bg.taxfiller.practice.dto.CatalogueGroupDto
import bg.taxfiller.practice.dto.CatalogueServiceDetail
import bg.taxfiller.practice.dto.CatalogueServiceDto
import bg.taxfiller.practice.dto.FirmServiceRef
import bg.taxfiller.practice.dto.LocalisedText
import bg.taxfiller.practice.dto.MissingFact
import bg.taxfiller.practice.dto.SeededService
import bg.taxfiller.practice.dto.ServiceCatalogueDto
import bg.taxfiller.practice.dto.ServiceSeedResult
import bg.taxfiller.practice.dto.ServiceSuggestionDto
import bg.taxfiller.practice.dto.ServiceSuggestions
import bg.taxfiller.practice.model.CatalogueView
import bg.taxfiller.practice.model.ClientSuggestions
import bg.taxfiller.practice.model.OfferedService
import bg.taxfiller.practice.model.SeededServices
import bg.taxfiller.practice.model.StoredRecord
import java.util.UUID

/** The ready-made services and suggestions as the API answers them (TX04). */
class ServiceCatalogueMapper {
    fun list(view: CatalogueView): ServiceCatalogueDto {
        val counts = view.items.groupingBy { it.service.group }.eachCount()
        return ServiceCatalogueDto(
            view.data.country,
            view.data.version,
            view.data.verify,
            view.data.groups.map { CatalogueGroupDto(it.key, text(it.name), counts[it.key] ?: 0) },
            view.items.map(::service),
        )
    }

    fun detail(
        data: ServiceCatalogueData,
        offered: OfferedService,
    ): CatalogueServiceDetail {
        val service = offered.service
        return CatalogueServiceDetail(
            service = service(offered),
            steps = service.steps.map(::text),
            documents =
                service.documents.map { type ->
                    data.documents.getValue(type).let { CatalogueDocumentDto(type, text(it.name), it.kind) }
                },
            deadlines = service.deadlines,
            dueRule = service.dueRule,
            dueDays = service.dueDays,
            leadDays = service.leadDays,
            preparedBy = service.preparedBy,
            review = service.review,
            clientApproves = service.clientApproves,
            records = service.records,
            verifyNote = service.verifyNote?.let(::text),
        )
    }

    fun seeded(result: SeededServices): ServiceSeedResult =
        ServiceSeedResult(result.created.map { SeededService(it.id, it.data.path("key").asText()) }, result.skipped)

    fun suggestions(
        clientId: UUID,
        found: ClientSuggestions,
    ): ServiceSuggestions =
        ServiceSuggestions(
            clientId,
            found.items.map {
                val service = it.service
                ServiceSuggestionDto(
                    service.key,
                    text(service.name),
                    service.group,
                    service.recurrence,
                    it.entityId,
                    text(it.rule.reason),
                    ref(it.own),
                )
            },
            found.missing.map { (entityId, fact) -> MissingFact(entityId, fact) },
        )

    private fun service(offered: OfferedService): CatalogueServiceDto {
        val service = offered.service
        return CatalogueServiceDto(
            key = service.key,
            name = text(service.name),
            group = service.group,
            description = text(service.description),
            buyers = service.buyers,
            recurrence = service.recurrence,
            stepCount = service.steps.size,
            documentCount = service.documents.size,
            verify = service.verify,
            firmService = ref(offered.own),
        )
    }

    private fun ref(own: StoredRecord?): FirmServiceRef? = own?.let { FirmServiceRef(it.id, it.status) }

    private fun text(text: CatalogueText) = LocalisedText(text.bg, text.en)
}
