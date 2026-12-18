package bg.taxfiller.testing.archsample.good.config

import bg.taxfiller.testing.archsample.good.event.CleanPublisher
import bg.taxfiller.testing.archsample.good.repository.CleanRepository
import bg.taxfiller.testing.archsample.good.service.CleanService

/** Wiring may use every package; the service reading its properties back is not a cycle. */
class CleanWiring {
    fun service(): CleanService = CleanService(CleanRepository(), CleanProperties(0), CleanPublisher())
}

data class CleanProperties(
    val extra: Int,
)
