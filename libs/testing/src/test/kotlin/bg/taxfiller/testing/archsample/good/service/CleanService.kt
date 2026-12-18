package bg.taxfiller.testing.archsample.good.service

import bg.taxfiller.testing.archsample.good.config.CleanProperties
import bg.taxfiller.testing.archsample.good.event.CleanPublisher
import bg.taxfiller.testing.archsample.good.repository.CleanRepository
import bg.taxfiller.testing.archsample.good.rules.CleanRule

class CleanService(
    private val repository: CleanRepository,
    private val properties: CleanProperties,
    private val publisher: CleanPublisher,
) {
    fun total(): Int = publisher.publish(CleanRule().apply(repository.count()) + properties.extra)
}
