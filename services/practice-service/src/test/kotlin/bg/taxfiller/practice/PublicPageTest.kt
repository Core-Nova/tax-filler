package bg.taxfiller.practice

import io.kotest.matchers.collections.shouldContainExactly
import io.kotest.matchers.shouldBe
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType
import org.springframework.test.web.servlet.get
import org.springframework.test.web.servlet.put

/**
 * AF56 (flag `portal.public_page`, on here): the firm's page as members set it, its checks, and the tokenless read at
 * its address with only live services, their default fees and the firm's branding.
 */
class PublicPageTest : JourneyTestBase() {
    @Test
    fun `a firm that set nothing reads a closed page, then sets it with If-Match once it exists`() {
        val firm = newFirm()
        val partner = partner(firm)
        val first = get("public-page", partner)
        first.status shouldBe 200
        first.body!!["enabled"].asBoolean() shouldBe false
        first.body!!["version"].asInt() shouldBe 0
        first.etag shouldBe null

        val service = pricedService(partner, "annual_return")
        val saved = openPage(partner, listOf(service.id), mapOf("intro" to mapOf("bg" to "Здравейте", "en" to "Hello")))
        saved.body!!["version"].asInt() shouldBe 1
        saved.etag shouldBe "\"1\""
        saved.body!!["slug"].asText() shouldBe slugFor(firm)

        putPage(partner, mapOf("enabled" to false)).status shouldBe 428
        putPage(partner, mapOf("enabled" to false), "\"7\"").code shouldBe "record_changed"
        val closed = putPage(partner, mapOf("enabled" to false, "slug" to slugFor(firm)), "\"1\"")
        closed.status shouldBe 200
        closed.body!!["version"].asInt() shouldBe 2
        get("public-page", accountant(firm)).body!!["enabled"].asBoolean() shouldBe false
    }

    @Test
    fun `the page refuses a taken address, a service that is not live, a non-member and an open page without address`() {
        val firm = newFirm()
        val partner = partner(firm)
        val other = partner(newFirm())
        openPage(other, emptyList())

        putPage(partner, mapOf("enabled" to true, "slug" to slugFor(other.firm))).code shouldBe "slug_taken"
        putPage(partner, mapOf("enabled" to true)).body!!["errors"][0]["field"].asText() shouldBe "slug"

        val retired = pricedService(partner, "old_service")
        move("services/${retired.id}", partner, retired.ifMatch(), "retired").status shouldBe 200
        val refused = putPage(partner, mapOf("enabled" to false, "serviceIds" to listOf(retired.id)))
        refused.status shouldBe 400
        refused.body!!["errors"][0]["code"].asText() shouldBe "service_not_live"

        val stranger = putPage(partner, mapOf("enabled" to false, "leadOwnerId" to someone(), "notifyMemberIds" to listOf(someone())))
        stranger.body!!["errors"].map { it["field"].asText() + ":" + it["code"].asText() } shouldContainExactly
            listOf("leadOwnerId:not_member", "notifyMemberIds[0]:not_member")
    }

    @Test
    fun `only firm managers set the page, any member reads it, no token is 401`() {
        val firm = newFirm()
        partner(firm)
        val accountant = accountant(firm)
        get("public-page", accountant).status shouldBe 200
        putPage(accountant, mapOf("enabled" to false)).status shouldBe 403
        read(mvc.get("/v1/public-page").andReturn().response).status shouldBe 401
    }

    @Test
    fun `the public read shows an open page with its live services and fees, and is 404 when closed or unknown`() {
        val firm = newFirm()
        val partner = partner(firm)
        val priced = pricedService(partner, "annual_return", "150.50")
        val unpriced = create("services", partner, mapOf("key" to "advice", "name" to "Example advice")).also { it.status shouldBe 201 }
        openPage(partner, listOf(priced.id, unpriced.id), mapOf("howItWorks" to mapOf("en" to "Three steps")))
        move("services/${unpriced.id}", partner, unpriced.ifMatch(), "retired").status shouldBe 200

        val page = publicPage(slugFor(firm))
        page.status shouldBe 200
        page.body!!["firmId"].asText() shouldBe firm
        page.body!!["services"].map { it["key"].asText() } shouldContainExactly listOf("annual_return")
        page.body!!["services"][0]["feeFrom"]["amount"].asText() shouldBe "150.50"
        page.body!!["services"][0]["feeFrom"]["currency"].asText() shouldBe "EUR"
        page.body!!["signUpOpen"].asBoolean() shouldBe true
        page.body!!["pageVersion"].asInt() shouldBe 1
        page.body!!["howItWorks"]["en"].asText() shouldBe "Three steps"

        publicPage("no-such-firm-page").status shouldBe 404
        publicPage("Not A Slug").status shouldBe 404
        putPage(partner, mapOf("enabled" to false, "slug" to slugFor(firm)), "\"1\"").status shouldBe 200
        publicPage(slugFor(firm)).status shouldBe 404
    }

    @Test
    fun `the read by firm id answers only the open page's address, and is 404 alike otherwise`() {
        val firm = newFirm()
        val partner = partner(firm)
        bySlugOf(firm).status shouldBe 404
        openPage(partner, emptyList(), mapOf("intro" to mapOf("en" to "Example intro")))

        val found = bySlugOf(firm)
        found.status shouldBe 200
        found.body!!
            .fieldNames()
            .asSequence()
            .toList() shouldContainExactly listOf("slug")
        found.body!!["slug"].asText() shouldBe slugFor(firm)

        bySlugOf(newFirm()).status shouldBe 404
        bySlugOf("not-a-firm-id").status shouldBe 404
        putPage(partner, mapOf("enabled" to false, "slug" to slugFor(firm)), "\"1\"").status shouldBe 200
        bySlugOf(firm).status shouldBe 404
    }

    private fun bySlugOf(firm: String): Answer = read(mvc.get("/v1/public/firms/by-id/$firm").andReturn().response)

    @Test
    fun `the public read carries the firm's branding when it has some`() {
        val firm = newFirm()
        val partner = partner(firm)
        openPage(partner, emptyList())
        publicPage(slugFor(firm)).body!!["name"].isNull shouldBe true
        read(
            mvc
                .put("/v1/firm-branding") {
                    header("Authorization", "Bearer ${partner.token}")
                    contentType = MediaType.APPLICATION_JSON
                    content = """{"displayName":"Example Accounting","accentColour":"#1F4E79"}"""
                }.andReturn()
                .response,
        ).status shouldBe 200
        val page = publicPage(slugFor(firm)).body!!
        page["name"].asText() shouldBe "Example Accounting"
        page["accent"].asText() shouldBe "#1f4e79"
        page["logoUrl"].isNull shouldBe true
    }
}
