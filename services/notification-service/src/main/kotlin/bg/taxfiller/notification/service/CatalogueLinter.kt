package bg.taxfiller.notification.service

import bg.taxfiller.notification.model.Audience
import bg.taxfiller.notification.model.Catalogue
import bg.taxfiller.notification.model.CatalogueEntry

/**
 * Static checks on the catalogue, used by the build test: texts are fixed (no placeholders), short enough for a lock
 * screen, free of words that point at tax data, and links take only id refs. `restricted` (V27) is for firm keys only: an
 * `account` key is never sent through `notify.requested`, so no publisher could declare its audience.
 */
class CatalogueLinter {
    fun lint(catalogue: Catalogue): List<String> = catalogue.entries.values.flatMap(::problems) + shared(catalogue)

    private fun problems(entry: CatalogueEntry): List<String> {
        val texts = entry.texts.values.flatMap { listOf(it.title, it.body) } + entry.label.values
        val problems = mutableListOf<String>()
        texts.filter { BRACES.containsMatchIn(it) }.forEach { problems += "${entry.key}: text has a placeholder: '$it'" }
        texts
            .flatMap {
                TaxDataWords.PATTERN
                    .findAll(it)
                    .map { m -> m.value }
                    .toList()
            }.distinct()
            .forEach {
                problems += "${entry.key}: suspicious word '$it'"
            }
        entry.texts.forEach { (locale, text) ->
            if (text.title.length > MAX_TITLE) problems += "${entry.key}/${locale.code}: title longer than $MAX_TITLE"
            if (text.body.length > MAX_BODY) problems += "${entry.key}/${locale.code}: body longer than $MAX_BODY"
        }
        entry.linkOptions().forEach { option ->
            if (!PATH.matches(CatalogueEntry.LINK_REF.replace(option, "x"))) {
                problems += "${entry.key}: link '${entry.link}' is not a plain app path with {ref} parts"
            }
        }
        entry.linkRefs().filterNot { it.endsWith("Id") || it == RECORD }.forEach {
            problems += "${entry.key}: link ref '$it' is not an id"
        }
        if (entry.restricted && entry.audience == Audience.ACCOUNT) problems += "${entry.key}: an account key cannot be restricted"
        return problems
    }

    private fun shared(catalogue: Catalogue): List<String> =
        (catalogue.button.values + catalogue.home.values)
            .filter { BRACES.containsMatchIn(it) }
            .map { "shared text has a placeholder: '$it'" }

    private companion object {
        val BRACES = Regex("[{}]")
        val PATH = Regex("^(/[a-z0-9_-]+)+$")
        const val RECORD = "record"

        /** What a lock screen shows without cutting the text. */
        const val MAX_TITLE = 60
        const val MAX_BODY = 160
    }
}
