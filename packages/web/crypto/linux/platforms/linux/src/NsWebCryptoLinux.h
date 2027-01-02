#ifndef NS_WEB_CRYPTO_LINUX_H
#define NS_WEB_CRYPTO_LINUX_H

#include <stddef.h>
#include <stdint.h>

#if defined(__GNUC__) || defined(__clang__)
#  define NS_CRYPTO_API __attribute__((visibility("default")))
#else
#  define NS_CRYPTO_API
#endif

#define NS_CRYPTO_MAX_DIGEST_SIZE 64u

#ifdef __cplusplus
extern "C" {
#endif

typedef enum ns_crypto_status {
  NS_CRYPTO_OK = 0,
  NS_CRYPTO_ERR_INVALID_ARG = -1,
  NS_CRYPTO_ERR_BUFFER_TOO_SMALL = -2,
  NS_CRYPTO_ERR_UNSUPPORTED_ALG = -3,
  NS_CRYPTO_ERR_ENTROPY = -4,
  NS_CRYPTO_ERR_AUTH_FAILED = -5,
} ns_crypto_status_t;

typedef enum ns_crypto_hash_alg {
  NS_CRYPTO_HASH_SHA1 = 1,
  NS_CRYPTO_HASH_SHA256 = 2,
  NS_CRYPTO_HASH_SHA384 = 3,
  NS_CRYPTO_HASH_SHA512 = 4,
} ns_crypto_hash_alg_t;

static inline size_t ns_crypto_hash_digest_size(ns_crypto_hash_alg_t alg) {
  switch (alg) {
    case NS_CRYPTO_HASH_SHA1: return 20u;
    case NS_CRYPTO_HASH_SHA256: return 32u;
    case NS_CRYPTO_HASH_SHA384: return 48u;
    case NS_CRYPTO_HASH_SHA512: return 64u;
    default: return 0u;
  }
}

/**
 * Returns 1 if OpenSSL libcrypto.so.3 (or 1.1) was dynamically loaded via dlopen,
 * or 0 if OpenSSL is unavailable.
 */
NS_CRYPTO_API int ns_linux_crypto_using_openssl(void);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_random_bytes(uint8_t *out, size_t len);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_digest(
    ns_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_hmac(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_hmac_verify(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_pbkdf2(
    ns_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_hkdf(
    ns_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len);

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_aes_gcm_encrypt(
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

NS_CRYPTO_API ns_crypto_status_t ns_linux_crypto_aes_gcm_decrypt(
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

#endif /* NS_WEB_CRYPTO_LINUX_H */
