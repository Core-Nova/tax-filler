package bg.taxfiller.work.service

import bg.taxfiller.work.model.TemplateContent
import bg.taxfiller.work.model.TemplateItem
import bg.taxfiller.work.model.TemplateKinds

/** One standard template a firm may start from. */
data class SeedTemplate(
    val kind: String,
    val name: String,
    val content: TemplateContent,
)

/**
 * The standard Bulgarian practice templates (AF38): generic working lists and messages, written once and edited by the
 * firm. They hold no client data and no legal claims: what a return needs is the tax-law skills' and the rule packs'
 * business; these are only prompts for the firm's own routine. Added on request (`POST /v1/templates/seed`), never
 * on their own.
 */
object TemplateSeeds {
    private fun tasks(vararg rows: Triple<String, Int?, String?>) =
        TemplateContent(items = rows.map { TemplateItem(it.first, it.second, it.third) })

    private fun items(vararg texts: String) = TemplateContent(items = texts.map { TemplateItem(it) })

    val ALL: List<SeedTemplate> =
        listOf(
            SeedTemplate(
                TemplateKinds.TASK_LIST,
                "Годишна данъчна декларация",
                tasks(
                    Triple("Поискайте документите от клиента за {job.period}", -30, null),
                    Triple("Прегледайте получените документи за {job.period}", -20, null),
                    Triple("Подгответе декларацията за {job.period}", -10, null),
                    Triple("Преглед от втори член на екипа", -5, null),
                    Triple("Одобрение от клиента", -3, "urgent"),
                    Triple("Подаване в НАП и запазване на входящия номер", 0, "urgent"),
                ),
            ),
            SeedTemplate(
                TemplateKinds.TASK_LIST,
                "Месечно ДДС",
                tasks(
                    Triple("Събиране на фактурите за {job.period}", -10, null),
                    Triple("Осчетоводяване и проверка на данните за {job.period}", -7, null),
                    Triple("Подготовка на дневниците и справката-декларация", -3, null),
                    Triple("Подаване и плащане до {deadline}", 0, "urgent"),
                ),
            ),
            SeedTemplate(
                TemplateKinds.CHECKLIST,
                "Проверка преди подаване",
                items(
                    "Данните на клиента са сверени с документите",
                    "Сумите са проверени спрямо първичните документи",
                    "Втори преглед е направен от друг член на екипа",
                    "Клиентът е одобрил подготвеното",
                    "Крайният срок {deadline} е в календара",
                ),
            ),
            SeedTemplate(
                TemplateKinds.REQUEST_LIST,
                "Документи за годишна декларация",
                TemplateContent(
                    title = "Документи за {job.title}",
                    dueInDays = 14,
                    items =
                        listOf(
                            "Удостоверение за доходите от работодател",
                            "Документи за платени осигуровки и вноски",
                            "Договори за наем или други граждански договори",
                            "Банкови извлечения за доходи от чужбина",
                            "Документи за дарения и други облекчения",
                        ).map { TemplateItem(it) },
                ),
            ),
            SeedTemplate(
                TemplateKinds.MESSAGE,
                "Напомняне за документи",
                TemplateContent(
                    subject = "Документи за {job.title}",
                    body =
                        "Здравейте, {client.name},\n\nза да подготвим {job.title} за {job.period}, ни трябват документите " +
                            "от списъка в портала. Моля, качете ги до {deadline}.\n\nПоздрави,\n{sender.name}\n{firm.name}",
                ),
            ),
            SeedTemplate(
                TemplateKinds.MESSAGE,
                "Готово за одобрение",
                TemplateContent(
                    subject = "{job.title} е готово за вашето одобрение",
                    body =
                        "Здравейте, {client.name},\n\nподготвихме {job.title} за {job.period}. Моля, прегледайте и одобрете " +
                            "в портала, за да подадем навреме (срок: {deadline}).\n\nПоздрави,\n{sender.name}\n{firm.name}",
                ),
            ),
        )
}
