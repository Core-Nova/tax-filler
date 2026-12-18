package bg.taxfiller.engine.rules

import bg.taxfiller.jurisdiction.LocalText
import com.fasterxml.jackson.core.JsonGenerator
import com.fasterxml.jackson.core.JsonParser
import com.fasterxml.jackson.core.type.TypeReference
import com.fasterxml.jackson.databind.DeserializationContext
import com.fasterxml.jackson.databind.JsonDeserializer
import com.fasterxml.jackson.databind.JsonSerializer
import com.fasterxml.jackson.databind.SerializerProvider
import com.fasterxml.jackson.databind.module.SimpleModule

/**
 * [LocalText] as JSON (CY19, contract `LocalText`): the language map itself, `{"bg": "…", "en": "…"}`. libs/jurisdiction
 * knows no JSON library, so the engine registers this module on the mappers that read pack files and on Spring's
 * (`config/JsonConfig`). A map with a key that is not a language tag, or an empty one, fails to read.
 */
object LocalTextJson {
    val module: SimpleModule =
        SimpleModule("LocalText")
            .addSerializer(LocalText::class.java, Serializer())
            .addDeserializer(LocalText::class.java, Deserializer())

    private class Serializer : JsonSerializer<LocalText>() {
        override fun serialize(
            value: LocalText,
            gen: JsonGenerator,
            serializers: SerializerProvider,
        ) {
            gen.writeStartObject()
            value.byLanguage.forEach { (language, text) -> gen.writeStringField(language, text) }
            gen.writeEndObject()
        }
    }

    private class Deserializer : JsonDeserializer<LocalText>() {
        override fun deserialize(
            parser: JsonParser,
            context: DeserializationContext,
        ): LocalText {
            val map: LinkedHashMap<String, String> = parser.readValueAs(MAP)
            return try {
                LocalText(map)
            } catch (e: IllegalArgumentException) {
                throw context.weirdStringException(map.toString(), LocalText::class.java, e.message)
            }
        }
    }

    private val MAP = object : TypeReference<LinkedHashMap<String, String>>() {}
}
