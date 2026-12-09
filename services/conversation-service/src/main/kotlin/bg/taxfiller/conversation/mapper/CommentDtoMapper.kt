package bg.taxfiller.conversation.mapper

import bg.taxfiller.conversation.dto.Comment
import bg.taxfiller.conversation.dto.CommentInput
import bg.taxfiller.conversation.dto.CommentPage
import bg.taxfiller.conversation.model.CommentChange
import bg.taxfiller.conversation.model.CommentPageView
import bg.taxfiller.conversation.model.CommentView
import bg.taxfiller.conversation.model.FieldProblem
import bg.taxfiller.conversation.model.NewComment
import bg.taxfiller.conversation.model.ValidationFailedException
import com.fasterxml.jackson.core.JsonProcessingException
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.databind.exc.MismatchedInputException
import jakarta.validation.Validator

/**
 * Model ↔ DTO of the comment routes: the `Comment` shape, pages, a create's `CommentInput` and an edit's merge patch
 * (checked with the same constraints; `record` cannot change). Problems name the field and a code, never a value.
 */
class CommentDtoMapper(
    private val json: ObjectMapper,
    private val validator: Validator,
) {
    fun comment(view: CommentView): Comment {
        val c = view.comment
        return Comment(c.id, c.record, c.authorId, view.body, c.mentions, c.version, c.createdAt, c.editedAt, c.deletedAt)
    }

    fun page(page: CommentPageView): CommentPage = CommentPage(page.items.map(::comment), page.nextCursor)

    fun newComment(input: CommentInput): NewComment =
        NewComment(
            input.record,
            input.body.orEmpty(),
            input.mentions.orEmpty().map {
                it.toString()
            },
        )

    fun requestText(input: CommentInput): String = json.writeValueAsString(input)

    /** An edit's merge patch: `body` and `mentions` (null mentions clears them); a `record` is refused (`immutable`). */
    fun change(patch: JsonNode): CommentChange {
        if (!patch.isObject) throw ValidationFailedException("body", "not_an_object")
        if (patch.has(RECORD)) throw ValidationFailedException(RECORD, "immutable")
        val input =
            try {
                json.treeToValue(patch, CommentInput::class.java)
            } catch (e: MismatchedInputException) {
                throw ValidationFailedException(e.path.joinToString(".") { it.fieldName ?: "[${it.index}]" }.ifEmpty { "body" }, "invalid")
            } catch (_: JsonProcessingException) {
                throw ValidationFailedException("body", "invalid")
            }
        val checked = if (patch.has(BODY)) input else input.copy(body = PLACEHOLDER)
        val problems =
            validator.validate(checked).map {
                FieldProblem(
                    it.propertyPath.toString(),
                    it.constraintDescriptor.annotation.annotationClass.simpleName ?: "invalid",
                )
            }
        if (problems.isNotEmpty()) throw ValidationFailedException(problems.sortedBy { it.field })
        val mentions = if (patch.has(MENTIONS)) input.mentions.orEmpty().map { it.toString() } else null
        return CommentChange(input.body.takeIf { patch.has(BODY) }, mentions)
    }

    private companion object {
        const val RECORD = "record"
        const val BODY = "body"
        const val MENTIONS = "mentions"

        /** Stands in for a body the patch leaves as it is, so only the fields it sends are checked. */
        const val PLACEHOLDER = "-"
    }
}
