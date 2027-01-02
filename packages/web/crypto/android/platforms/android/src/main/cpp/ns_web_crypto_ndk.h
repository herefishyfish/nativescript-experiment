#ifndef NS_WEB_CRYPTO_NDK_H
#define NS_WEB_CRYPTO_NDK_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#if defined(_WIN32)
#  if defined(NS_WEB_CRYPTO_EXPORTS)
#    define NS_CRYPTO_API __declspec(dllexport)
#  else
#    define NS_CRYPTO_API
#  endif
#elif defined(__GNUC__) || defined(__clang__)
#  define NS_CRYPTO_API __attribute__((visibility("default")))
#else
#  define NS_CRYPTO_API
#endif

#define NS_CRYPTO_SHA256_DIGEST_SIZE 32u
#define NS_CRYPTO_SHA384_DIGEST_SIZE 48u
#define NS_CRYPTO_SHA512_DIGEST_SIZE 64u
#define NS_CRYPTO_MAX_DIGEST_SIZE 64u
#define NS_CRYPTO_AES_BLOCK_SIZE 16u
#define NS_CRYPTO_GCM_MAX_TAG_SIZE 16u
#define NS_CRYPTO_MAX_RANDOM_BYTES 65536u

typedef enum ns_crypto_status {
  NS_CRYPTO_OK = 0,
  NS_CRYPTO_ERR_INVALID_ARG = -1,
  NS_CRYPTO_ERR_BUFFER_TOO_SMALL = -2,
  NS_CRYPTO_ERR_UNSUPPORTED_ALG = -3,
  NS_CRYPTO_ERR_AUTH_FAILED = -4,
  NS_CRYPTO_ERR_ENTROPY_FAILED = -5,
  NS_CRYPTO_ERR_OUTPUT_TOO_LARGE = -6
} ns_crypto_status_t;

typedef enum ns_crypto_hash_alg {
  NS_CRYPTO_HASH_SHA256 = 1,
  NS_CRYPTO_HASH_SHA384 = 2,
  NS_CRYPTO_HASH_SHA512 = 3
} ns_crypto_hash_alg_t;

/**
 * Securely zeros sensitive memory using a volatile pointer barrier.
 */
NS_CRYPTO_API void ns_crypto_secure_zero(void *ptr, size_t len);

/**
 * Constant-time byte slice equality check. Returns 1 if equal, 0 otherwise.
 */
NS_CRYPTO_API int ns_crypto_constant_time_eq(const uint8_t *a, const uint8_t *b, size_t len);

/**
 * Returns digest byte length for the given hash algorithm, or 0 if unsupported.
 */
NS_CRYPTO_API size_t ns_crypto_hash_digest_size(ns_crypto_hash_alg_t alg);

/**
 * Fills `out` with `len` cryptographically secure random bytes using getrandom(2)
 * with /dev/urandom fallback on Linux/Android POSIX targets.
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_random_bytes(uint8_t *out, size_t len);

/**
 * Computes SHA-256, SHA-384, or SHA-512 digest (FIPS 180-4).
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_digest(
    ns_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

/**
 * Computes HMAC-SHA256, HMAC-SHA384, or HMAC-SHA512 (RFC 2104).
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_hmac(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

/**
 * Constant-time HMAC verification. Sets `*out_valid` to 1 on match, 0 otherwise.
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_hmac_verify(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid);

/**
 * PBKDF2-HMAC key derivation (RFC 8018).
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_pbkdf2(
    ns_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len);

/**
 * HKDF-Extract + HKDF-Expand key derivation (RFC 5869).
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_hkdf(
    ns_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len);

/**
 * AES-128/192/256-GCM authenticated encryption (NIST SP 800-38D).
 * `key_len` must be 16, 24, or 32 bytes. `tag_len` must be 4, 8, or 12..16 bytes.
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_aes_gcm_encrypt(
    const uint8_t *key,
    size_t key_len,
    const uint8_t *iv,
    size_t iv_len,
    const uint8_t *aad,
    size_t aad_len,
    const uint8_t *plaintext,
    size_t plaintext_len,
    uint8_t *ciphertext,
    uint8_t *tag,
    size_t tag_len);

/**
 * AES-128/192/256-GCM authenticated decryption (NIST SP 800-38D).
 * Verifies tag in constant time; zeros `plaintext` and returns NS_CRYPTO_ERR_AUTH_FAILED
 * on authentication failure.
 */
NS_CRYPTO_API ns_crypto_status_t ns_crypto_aes_gcm_decrypt(
    const uint8_t *key,
    size_t key_len,
    const uint8_t *iv,
    size_t iv_len,
    const uint8_t *aad,
    size_t aad_len,
    const uint8_t *ciphertext,
    size_t ciphertext_len,
    const uint8_t *tag,
    size_t tag_len,
    uint8_t *plaintext);

#ifdef __cplusplus
}
#endif

#endif /* NS_WEB_CRYPTO_NDK_H */
