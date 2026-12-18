package bg.taxfiller.testing.archsample.bad.service

import bg.taxfiller.testing.archsample.bad.repository.LoopRepository

class LoopService(
    private val repository: LoopRepository,
) {
    fun size(): Int = 1

    fun again(): Int = repository.touch(this)
}
