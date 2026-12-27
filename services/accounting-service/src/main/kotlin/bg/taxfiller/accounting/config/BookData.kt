package bg.taxfiller.accounting.config

import bg.taxfiller.accounting.model.books.BookAccount
import bg.taxfiller.accounting.model.books.BookTexts
import bg.taxfiller.accounting.model.books.PostingRules
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import org.yaml.snakeyaml.LoaderOptions
import org.yaml.snakeyaml.Yaml
import org.yaml.snakeyaml.constructor.SafeConstructor

/** What the module ships for the books of a country (`resources/books/{country}`): the starting chart, the rules and the texts. */
data class BookData(
    val accounts: List<BookAccount>,
    val rules: PostingRules,
    val texts: BookTexts,
) {
    companion object {
        /** Reads the files of [country]; a missing or malformed one stops the service. */
        fun of(
            country: String,
            json: ObjectMapper,
        ): BookData {
            val folder = "books/${country.lowercase()}"
            val accounts = tree(json, "$folder/chart.yaml").path("accounts")
            return BookData(
                accounts.map { json.treeToValue(it, BookAccount::class.java).copy(verify = true, origin = BookAccount.LIST) },
                json.treeToValue(tree(json, "$folder/posting-rules.yaml"), PostingRules::class.java),
                json.treeToValue(tree(json, "$folder/texts.yaml"), BookTexts::class.java),
            )
        }

        private fun tree(
            json: ObjectMapper,
            resource: String,
        ): JsonNode {
            val stream = BookData::class.java.classLoader.getResourceAsStream(resource)
            checkNotNull(stream) { "$resource is not on the classpath" }
            return json.valueToTree(stream.use { Yaml(SafeConstructor(LoaderOptions())).load<Any>(it) })
        }
    }
}
