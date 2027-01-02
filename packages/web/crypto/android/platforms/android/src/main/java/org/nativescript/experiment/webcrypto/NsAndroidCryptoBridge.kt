package org.nativescript.experiment.webcrypto

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Android platform WebCrypto bridge backed by standard JCA/JCE providers
 * (`java.security.*` and `javax.crypto.*`).
 *
 * On Android, these APIs delegate to Conscrypt/BoringSSL native C/ASM
 * implementations with hardware AES/SHA acceleration and Linux `getrandom(2)`
 * entropy via `java.security.SecureRandom`.
 */
object NsAndroidCryptoBridge {
    private const val MAX_RANDOM_BYTES = 65536
    private const val AES_BLOCK_BYTES = 16
    private val VALID_AES_KEY_SIZES = setOf(16, 24, 32)
    private val VALID_GCM_TAG_BITS = setOf(32, 64, 96, 104, 112, 120, 128)
    private val secureRandom = SecureRandom()

    @JvmStatic
    fun getRandomValues(length: Int): ByteArray {
        require(length in 0..MAX_RANDOM_BYTES) {
            "getRandomValues length must be in 0..$MAX_RANDOM_BYTES (got $length)"
        }
        if (length == 0) {
            return ByteArray(0)
        }
        val out = ByteArray(length)
        secureRandom.nextBytes(out)
        return out
    }

    @JvmStatic
    fun digest(algorithm: String, data: ByteArray): ByteArray {
        val jcaAlg = normalizeDigestAlgorithm(algorithm)
        return MessageDigest.getInstance(jcaAlg).digest(data)
    }

    @JvmStatic
    fun hmacSign(hashAlg: String, key: ByteArray, data: ByteArray): ByteArray {
        val macAlg = normalizeHmacAlgorithm(hashAlg)
        // RFC 2104 treats a 0-byte key identically to a zero-padded key block;
        // SecretKeySpec rejects 0-length arrays, so pass a single zero byte.
        val keyBytes = if (key.isEmpty()) ByteArray(1) else key
        val mac = Mac.getInstance(macAlg)
        mac.init(SecretKeySpec(keyBytes, macAlg))
        return mac.doFinal(data)
    }

    @JvmStatic
    fun hmacVerify(hashAlg: String, key: ByteArray, sig: ByteArray, data: ByteArray): Boolean {
        val expected = hmacSign(hashAlg, key, data)
        return MessageDigest.isEqual(expected, sig)
    }

    @JvmStatic
    fun aesGcmEncrypt(
        key: ByteArray,
        iv: ByteArray,
        aad: ByteArray?,
        tagLengthBits: Int,
        plaintext: ByteArray,
    ): ByteArray {
        validateAesKey(key)
        require(iv.isNotEmpty()) { "AES-GCM iv must not be empty" }
        require(tagLengthBits in VALID_GCM_TAG_BITS) {
            "Unsupported AES-GCM tagLengthBits: $tagLengthBits"
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.ENCRYPT_MODE,
            SecretKeySpec(key, "AES"),
            GCMParameterSpec(tagLengthBits, iv),
        )
        if (aad != null && aad.isNotEmpty()) {
            cipher.updateAAD(aad)
        }
        return cipher.doFinal(plaintext)
    }

    @JvmStatic
    fun aesGcmDecrypt(
        key: ByteArray,
        iv: ByteArray,
        aad: ByteArray?,
        tagLengthBits: Int,
        ciphertextWithTag: ByteArray,
    ): ByteArray {
        validateAesKey(key)
        require(iv.isNotEmpty()) { "AES-GCM iv must not be empty" }
        require(tagLengthBits in VALID_GCM_TAG_BITS) {
            "Unsupported AES-GCM tagLengthBits: $tagLengthBits"
        }
        val tagBytes = tagLengthBits / 8
        require(ciphertextWithTag.size >= tagBytes) {
            "AES-GCM ciphertext is shorter than authentication tag ($tagBytes bytes)"
        }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(
            Cipher.DECRYPT_MODE,
            SecretKeySpec(key, "AES"),
            GCMParameterSpec(tagLengthBits, iv),
        )
        if (aad != null && aad.isNotEmpty()) {
            cipher.updateAAD(aad)
        }
        return cipher.doFinal(ciphertextWithTag)
    }

    @JvmStatic
    fun aesCbcEncrypt(key: ByteArray, iv: ByteArray, plaintext: ByteArray): ByteArray {
        validateAesKey(key)
        require(iv.size == AES_BLOCK_BYTES) {
            "AES-CBC iv must be $AES_BLOCK_BYTES bytes (got ${iv.size})"
        }
        val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
        return cipher.doFinal(plaintext)
    }

    @JvmStatic
    fun aesCbcDecrypt(key: ByteArray, iv: ByteArray, ciphertext: ByteArray): ByteArray {
        validateAesKey(key)
        require(iv.size == AES_BLOCK_BYTES) {
            "AES-CBC iv must be $AES_BLOCK_BYTES bytes (got ${iv.size})"
        }
        val cipher = Cipher.getInstance("AES/CBC/PKCS5Padding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(iv))
        return cipher.doFinal(ciphertext)
    }

    @JvmStatic
    fun aesCtrEncrypt(key: ByteArray, counter: ByteArray, plaintext: ByteArray): ByteArray {
        validateAesKey(key)
        require(counter.size == AES_BLOCK_BYTES) {
            "AES-CTR counter must be $AES_BLOCK_BYTES bytes (got ${counter.size})"
        }
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(counter))
        return cipher.doFinal(plaintext)
    }

    @JvmStatic
    fun aesCtrDecrypt(key: ByteArray, counter: ByteArray, ciphertext: ByteArray): ByteArray {
        validateAesKey(key)
        require(counter.size == AES_BLOCK_BYTES) {
            "AES-CTR counter must be $AES_BLOCK_BYTES bytes (got ${counter.size})"
        }
        val cipher = Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), IvParameterSpec(counter))
        return cipher.doFinal(ciphertext)
    }

    /**
     * RFC 2898 PBKDF2-HMAC composed directly over platform `javax.crypto.Mac`
     * (BoringSSL/Conscrypt) using raw password bytes without UTF-8 transcoding,
     * preserving arbitrary binary passwords losslessly.
     */
    @JvmStatic
    fun pbkdf2DeriveBits(
        hashAlg: String,
        password: ByteArray,
        salt: ByteArray,
        iterations: Int,
        bitLength: Int,
    ): ByteArray {
        val macAlg = normalizeHmacAlgorithm(hashAlg)
        val hashLen = hashDigestLength(hashAlg)
        require(iterations >= 1) { "PBKDF2 iterations must be >= 1 (got $iterations)" }
        require(bitLength >= 0 && bitLength % 8 == 0) {
            "PBKDF2 bitLength must be a non-negative multiple of 8 (got $bitLength)"
        }
        val lengthBytes = bitLength / 8
        if (lengthBytes == 0) {
            return ByteArray(0)
        }
        // RFC 2104 treats a 0-byte key identically to a zero-padded key block;
        // SecretKeySpec rejects 0-length arrays, so pass a single zero byte.
        val keyBytes = if (password.isEmpty()) ByteArray(1) else password
        val mac = Mac.getInstance(macAlg)
        mac.init(SecretKeySpec(keyBytes, macAlg))

        val blockCount = (lengthBytes + hashLen - 1) / hashLen
        val dk = ByteArray(lengthBytes)
        val intBlock = ByteArray(4)
        var offset = 0
        for (blockIndex in 1..blockCount) {
            intBlock[0] = (blockIndex ushr 24).toByte()
            intBlock[1] = (blockIndex ushr 16).toByte()
            intBlock[2] = (blockIndex ushr 8).toByte()
            intBlock[3] = blockIndex.toByte()

            mac.reset()
            if (salt.isNotEmpty()) {
                mac.update(salt)
            }
            mac.update(intBlock)
            var u = mac.doFinal()
            val t = u.copyOf()
            try {
                for (iter in 2..iterations) {
                    mac.reset()
                    val nextU = mac.doFinal(u)
                    u.fill(0)
                    u = nextU
                    for (j in 0 until hashLen) {
                        t[j] = (t[j].toInt() xor u[j].toInt()).toByte()
                    }
                }
                val toCopy = minOf(hashLen, lengthBytes - offset)
                System.arraycopy(t, 0, dk, offset, toCopy)
                offset += toCopy
            } finally {
                u.fill(0)
                t.fill(0)
            }
        }
        return dk
    }

    /**
     * RFC 5869 HKDF (Extract + Expand) composed directly over platform `javax.crypto.Mac`.
     */
    @JvmStatic
    fun hkdfDeriveBits(
        hashAlg: String,
        ikm: ByteArray,
        salt: ByteArray,
        info: ByteArray,
        bitLength: Int,
    ): ByteArray {
        val macAlg = normalizeHmacAlgorithm(hashAlg)
        val hashLen = hashDigestLength(hashAlg)
        require(bitLength >= 0 && bitLength % 8 == 0) {
            "HKDF bitLength must be a non-negative multiple of 8 (got $bitLength)"
        }
        val lengthBytes = bitLength / 8
        if (lengthBytes == 0) {
            return ByteArray(0)
        }
        val maxOutputBytes = 255 * hashLen
        require(lengthBytes <= maxOutputBytes) {
            "HKDF output length ($lengthBytes) exceeds maximum ($maxOutputBytes)"
        }

        val effectiveSalt = if (salt.isEmpty()) ByteArray(hashLen) else salt
        val prk = hmacSign(hashAlg, effectiveSalt, ikm)
        var previous = ByteArray(0)
        return try {
            val blockCount = (lengthBytes + hashLen - 1) / hashLen
            val okm = ByteArray(lengthBytes)
            val mac = Mac.getInstance(macAlg)
            mac.init(SecretKeySpec(prk, macAlg))
            var offset = 0
            for (counter in 1..blockCount) {
                mac.reset()
                if (previous.isNotEmpty()) {
                    mac.update(previous)
                }
                if (info.isNotEmpty()) {
                    mac.update(info)
                }
                mac.update(counter.toByte())
                val next = mac.doFinal()
                previous.fill(0)
                previous = next
                val toCopy = minOf(hashLen, lengthBytes - offset)
                System.arraycopy(previous, 0, okm, offset, toCopy)
                offset += toCopy
            }
            okm
        } finally {
            prk.fill(0)
            previous.fill(0)
        }
    }

    private fun validateAesKey(key: ByteArray) {
        require(key.size in VALID_AES_KEY_SIZES) {
            "AES key must be 16, 24, or 32 bytes (got ${key.size})"
        }
    }

    private fun canonicalHashKey(algorithm: String): String =
        when (algorithm.trim().uppercase(Locale.ROOT)) {
            "SHA-1", "SHA1" -> "SHA-1"
            "SHA-256", "SHA256" -> "SHA-256"
            "SHA-384", "SHA384" -> "SHA-384"
            "SHA-512", "SHA512" -> "SHA-512"
            else -> throw IllegalArgumentException("Unsupported hash algorithm: $algorithm")
        }

    private fun normalizeDigestAlgorithm(algorithm: String): String = canonicalHashKey(algorithm)

    private fun normalizeHmacAlgorithm(algorithm: String): String =
        when (canonicalHashKey(algorithm)) {
            "SHA-1" -> "HmacSHA1"
            "SHA-256" -> "HmacSHA256"
            "SHA-384" -> "HmacSHA384"
            "SHA-512" -> "HmacSHA512"
            else -> throw IllegalArgumentException("Unsupported HMAC hash algorithm: $algorithm")
        }

    private fun hashDigestLength(algorithm: String): Int =
        when (canonicalHashKey(algorithm)) {
            "SHA-1" -> 20
            "SHA-256" -> 32
            "SHA-384" -> 48
            "SHA-512" -> 64
            else -> throw IllegalArgumentException("Unsupported hash algorithm: $algorithm")
        }
}
