#ifndef NS_WEB_CRYPTO_WINDOWS_H
#define NS_WEB_CRYPTO_WINDOWS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#if defined(_WIN32)
#  if defined(NS_WEB_CRYPTO_WIN_EXPORTS)
#    define NS_WIN_CRYPTO_API __declspec(dllexport)
#  else
#    define NS_WIN_CRYPTO_API __declspec(dllimport)
#  endif
#else
#  define NS_WIN_CRYPTO_API __attribute__((visibility("default")))
#endif

typedef enum ns_win_crypto_status {
  NS_WIN_CRYPTO_OK = 0,
  NS_WIN_CRYPTO_ERR_INVALID_ARG = -1,
  NS_WIN_CRYPTO_ERR_BUFFER_TOO_SMALL = -2,
  NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG = -3,
  NS_WIN_CRYPTO_ERR_AUTH_FAILED = -4,
  NS_WIN_CRYPTO_ERR_BCRYPT_FAILED = -5
} ns_win_crypto_status_t;

typedef enum ns_win_crypto_hash_alg {
  NS_WIN_CRYPTO_HASH_SHA256 = 1,
  NS_WIN_CRYPTO_HASH_SHA384 = 2,
  NS_WIN_CRYPTO_HASH_SHA512 = 3
} ns_win_crypto_hash_alg_t;

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_random_bytes(uint8_t *out, size_t len);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_digest(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_hmac(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_hmac_verify(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_pbkdf2(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_hkdf(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len);

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_aes_gcm_encrypt(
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

NS_WIN_CRYPTO_API ns_win_crypto_status_t ns_win_crypto_aes_gcm_decrypt(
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

#endif /* NS_WEB_CRYPTO_WINDOWS_H */
