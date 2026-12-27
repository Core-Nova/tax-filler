package bg.taxfiller.work.service

import bg.taxfiller.catalogue.CatalogueService
import bg.taxfiller.catalogue.CatalogueText
import bg.taxfiller.catalogue.ServiceCatalogueData
import bg.taxfiller.work.model.JobTemplateKind
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.node.ArrayNode
import com.fasterxml.jackson.databind.node.ObjectNode

/** Writes services of [catalogue] as `JobTemplateData` with the texts of one language. */
class CatalogueTemplates(
    private val catalogue: ServiceCatalogueData,
    private val language: String,
    private val json: ObjectMapper,
) {
    /** The template of [service], due on its rule when [ruleKnown], else on the catalogue's planning days. */
    fun template(
        service: CatalogueService,
        ruleKnown: Boolean,
    ): ObjectNode {
        val data = json.createObjectNode()
        data.put(JobTemplateKind.NAME, text(service.name)).put(JobTemplateKind.SERVICE_KEY, service.key)
        data.put(JobTemplateKind.RECURRENCE, service.recurrence)
        val rule = service.dueRule?.takeIf { ruleKnown }
        if (rule != null) data.put(JobTemplateKind.DUE_RULE, rule) else data.put(JobTemplateKind.DUE_DAYS, service.dueDays)
        service.leadDays?.let { data.put(JobTemplateKind.LEAD_DAYS, it) }
        data.put(JobTemplateKind.PREPARED_BY, service.preparedBy).put(JobTemplateKind.REVIEW, service.review)
        data.put(JobTemplateKind.CLIENT_APPROVES, service.clientApproves)
        data.putArray(JobTemplateKind.CHECKLIST).apply { service.steps.forEach { add(text(it)) } }
        tasks(service, data.putArray(JobTemplateKind.TASKS))
        requestItems(service, data)
        return data
    }

    private fun tasks(
        service: CatalogueService,
        tasks: ArrayNode,
    ) = catalogue.tasksOf(service).forEach {
        tasks.addObject().put(TITLE, text(it.name)).put("dueOffsetDays", -daysBefore(service, it.daysBefore))
    }

    private fun requestItems(
        service: CatalogueService,
        data: ObjectNode,
    ) {
        if (service.documents.isEmpty()) return
        data.put(JobTemplateKind.REQUEST_DAYS, daysBefore(service, catalogue.tasks.documents.daysBefore))
        val items = data.putArray(JobTemplateKind.REQUEST_ITEMS)
        service.documents.forEach { type ->
            val document = catalogue.documents.getValue(type)
            items
                .addObject()
                .put(TITLE, text(document.name))
                .put("docType", type)
                .put("kind", document.kind)
        }
    }

    /** Never earlier than the start of work that is due a few days after it. */
    private fun daysBefore(
        service: CatalogueService,
        days: Map<String, Int>,
    ): Int {
        val wanted = days[service.recurrence] ?: 0
        return if (service.periodic) wanted else minOf(wanted, service.dueDays)
    }

    private fun text(text: CatalogueText): String = if (language == ENGLISH) text.en else text.bg

    private companion object {
        const val ENGLISH = "en"
        const val TITLE = "title"
    }
}
