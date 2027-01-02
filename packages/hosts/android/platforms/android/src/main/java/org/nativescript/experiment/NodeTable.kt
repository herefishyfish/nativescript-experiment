package org.nativescript.experiment

/**
 * Open-addressing `Int -> V` map for kernel `NodeId` lookups on the batch replay hot path.
 *
 * Replaces `ConcurrentHashMap<Int, V>`, which boxes every key above 127 and pays for
 * striped-lock concurrency we never use: every access happens on the Android UI thread
 * (batch replay runs inside `runOnUiThreadSync`, and the JS thread is the UI thread).
 *
 * Linear probing with backward-shift deletion (no tombstones), power-of-two capacity,
 * max load factor 0.5. Key `0` is reserved (`NODE_ID_NULL`) and never stored.
 */
internal class NodeTable<V : Any>(initialCapacity: Int = 1024) {
    private var keys = IntArray(tableSizeFor(initialCapacity * 2))
    @Suppress("UNCHECKED_CAST")
    private var vals = arrayOfNulls<Any>(keys.size) as Array<V?>
    private var mask = keys.size - 1

    var size: Int = 0
        private set

    fun isEmpty(): Boolean = size == 0

    operator fun get(key: Int): V? {
        if (key == 0) return null
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == key) return vals[i]
            if (k == 0) return null
            i = (i + 1) and mask
        }
    }

    fun containsKey(key: Int): Boolean = get(key) != null

    operator fun set(key: Int, value: V) {
        require(key != 0) { "NodeId 0 is reserved" }
        if ((size + 1) * 2 > keys.size) grow()
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == key) {
                vals[i] = value
                return
            }
            if (k == 0) {
                keys[i] = key
                vals[i] = value
                size++
                return
            }
            i = (i + 1) and mask
        }
    }

    fun remove(key: Int): V? {
        if (key == 0) return null
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == 0) return null
            if (k == key) break
            i = (i + 1) and mask
        }
        val removed = vals[i]
        // Backward-shift deletion keeps probe chains intact without tombstones.
        var hole = i
        var j = (i + 1) and mask
        while (keys[j] != 0) {
            val home = mix(keys[j]) and mask
            val shouldMove = if (hole <= j) (home <= hole || home > j) else (home <= hole && home > j)
            if (shouldMove) {
                keys[hole] = keys[j]
                vals[hole] = vals[j]
                hole = j
            }
            j = (j + 1) and mask
        }
        keys[hole] = 0
        vals[hole] = null
        size--
        return removed
    }

    /** Snapshot of live values. Allocates; use only on diagnostic / verification paths. */
    val values: List<V>
        get() {
            val out = ArrayList<V>(size)
            for (idx in keys.indices) {
                if (keys[idx] != 0) out.add(vals[idx]!!)
            }
            return out
        }

    private fun grow() {
        val oldKeys = keys
        val oldVals = vals
        keys = IntArray(oldKeys.size * 2)
        @Suppress("UNCHECKED_CAST")
        vals = arrayOfNulls<Any>(keys.size) as Array<V?>
        mask = keys.size - 1
        size = 0
        for (idx in oldKeys.indices) {
            val k = oldKeys[idx]
            if (k != 0) set(k, oldVals[idx]!!)
        }
    }

    private companion object {
        fun tableSizeFor(n: Int): Int {
            var cap = 16
            while (cap < n) cap = cap shl 1
            return cap
        }

        /** Fibonacci hashing: sequential NodeIds spread across the table. */
        fun mix(key: Int): Int = (key * -0x61c88647) xor (key ushr 16)
    }
}

/**
 * Open-addressing primitive `Int -> Int` map for `NodeId -> backendId` lookups on the hot batch
 * dispatch path. Zero boxing, linear probing with backward-shift deletion.
 * Key `0` is reserved (`NODE_ID_NULL`) and missing entries return `0`.
 */
internal class IntIntTable(initialCapacity: Int = 1024) {
    private var keys = IntArray(tableSizeFor(initialCapacity * 2))
    private var vals = IntArray(keys.size)
    private var mask = keys.size - 1

    var size: Int = 0
        private set

    fun isEmpty(): Boolean = size == 0

    operator fun get(key: Int): Int {
        if (key == 0) return 0
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == key) return vals[i]
            if (k == 0) return 0
            i = (i + 1) and mask
        }
    }

    fun containsKey(key: Int): Boolean = get(key) != 0

    operator fun set(key: Int, value: Int) {
        require(key != 0) { "NodeId 0 is reserved" }
        if ((size + 1) * 2 > keys.size) grow()
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == key) {
                vals[i] = value
                return
            }
            if (k == 0) {
                keys[i] = key
                vals[i] = value
                size++
                return
            }
            i = (i + 1) and mask
        }
    }

    fun remove(key: Int): Int {
        if (key == 0) return 0
        var i = mix(key) and mask
        while (true) {
            val k = keys[i]
            if (k == 0) return 0
            if (k == key) break
            i = (i + 1) and mask
        }
        val removed = vals[i]
        var hole = i
        var j = (i + 1) and mask
        while (keys[j] != 0) {
            val home = mix(keys[j]) and mask
            val shouldMove = if (hole <= j) (home <= hole || home > j) else (home <= hole && home > j)
            if (shouldMove) {
                keys[hole] = keys[j]
                vals[hole] = vals[j]
                hole = j
            }
            j = (j + 1) and mask
        }
        keys[hole] = 0
        vals[hole] = 0
        size--
        return removed
    }

    private fun grow() {
        val oldKeys = keys
        val oldVals = vals
        keys = IntArray(oldKeys.size * 2)
        vals = IntArray(keys.size)
        mask = keys.size - 1
        size = 0
        for (idx in oldKeys.indices) {
            val k = oldKeys[idx]
            if (k != 0) set(k, oldVals[idx])
        }
    }

    private companion object {
        fun tableSizeFor(n: Int): Int {
            var cap = 16
            while (cap < n) cap = cap shl 1
            return cap
        }

        fun mix(key: Int): Int = (key * -0x61c88647) xor (key ushr 16)
    }
}
