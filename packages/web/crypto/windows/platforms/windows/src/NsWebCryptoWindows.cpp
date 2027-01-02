#include "NsWebCryptoWindows.h"

#include <cstring>
#include <vector>

#if defined(_WIN32)
#  include <windows.h>
#  include <bcrypt.h>
#  pragma comment(lib, "bcrypt.lib")

namespace {

struct AlgHandle {
  BCRYPT_ALG_HANDLE handle = nullptr;
  ~AlgHandle() {
    if (handle != nullptr) {
      BCryptCloseAlgorithmProvider(handle, 0);
    }
  }
  AlgHandle() = default;
  AlgHandle(const AlgHandle &) = delete;
  AlgHandle &operator=(const AlgHandle &) = delete;
};

struct HashHandle {
  BCRYPT_HASH_HANDLE handle = nullptr;
  ~HashHandle() {
    if (handle != nullptr) {
      BCryptDestroyHash(handle);
    }
  }
  HashHandle() = default;
  HashHandle(const HashHandle &) = delete;
  HashHandle &operator=(const HashHandle &) = delete;
};

struct KeyHandle {
  BCRYPT_KEY_HANDLE handle = nullptr;
  ~KeyHandle() {
    if (handle != nullptr) {
      BCryptDestroyKey(handle);
    }
  }
  KeyHandle() = default;
  KeyHandle(const KeyHandle &) = delete;
  KeyHandle &operator=(const KeyHandle &) = delete;
};

const wchar_t *hash_alg_id(ns_win_crypto_hash_alg_t alg, size_t *out_size) {
  switch (alg) {
    case NS_WIN_CRYPTO_HASH_SHA256:
      if (out_size) *out_size = 32u;
      return BCRYPT_SHA256_ALGORITHM;
    case NS_WIN_CRYPTO_HASH_SHA384:
      if (out_size) *out_size = 48u;
      return BCRYPT_SHA384_ALGORITHM;
    case NS_WIN_CRYPTO_HASH_SHA512:
      if (out_size) *out_size = 64u;
      return BCRYPT_SHA512_ALGORITHM;
    default:
      if (out_size) *out_size = 0u;
      return nullptr;
  }
}

int constant_time_eq(const uint8_t *a, const uint8_t *b, size_t len) {
  volatile uint8_t diff = 0u;
  for (size_t i = 0u; i < len; ++i) {
    diff = static_cast<uint8_t>(diff | static_cast<uint8_t>(a[i] ^ b[i]));
  }
  return diff == 0u ? 1 : 0;
}

void secure_zero(void *ptr, size_t len) {
  if (ptr != nullptr && len > 0u) {
    SecureZeroMemory(ptr, len);
  }
}

ns_win_crypto_status_t bcrypt_hmac_parts(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *p1,
    size_t p1_len,
    const uint8_t *p2,
    size_t p2_len,
    const uint8_t *p3,
    size_t p3_len,
    uint8_t *out,
    size_t digest_len) {
  size_t expected_len = 0u;
  const wchar_t *alg_id = hash_alg_id(alg, &expected_len);
  if (alg_id == nullptr || digest_len < expected_len) {
    return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  }

  AlgHandle alg_handle;
  NTSTATUS st = BCryptOpenAlgorithmProvider(
      &alg_handle.handle, alg_id, nullptr, BCRYPT_ALG_HANDLE_HMAC_FLAG);
  if (!BCRYPT_SUCCESS(st)) {
    return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  }

  HashHandle hash_handle;
  st = BCryptCreateHash(
      alg_handle.handle,
      &hash_handle.handle,
      nullptr,
      0u,
      const_cast<PUCHAR>(key),
      static_cast<ULONG>(key_len),
      0u);
  if (!BCRYPT_SUCCESS(st)) {
    return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  }

  if (p1_len > 0u && !BCRYPT_SUCCESS(BCryptHashData(hash_handle.handle, const_cast<PUCHAR>(p1), static_cast<ULONG>(p1_len), 0u))) {
    return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  }
  if (p2_len > 0u && !BCRYPT_SUCCESS(BCryptHashData(hash_handle.handle, const_cast<PUCHAR>(p2), static_cast<ULONG>(p2_len), 0u))) {
    return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  }
  if (p3_len > 0u && !BCRYPT_SUCCESS(BCryptHashData(hash_handle.handle, const_cast<PUCHAR>(p3), static_cast<ULONG>(p3_len), 0u))) {
    return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  }

  st = BCryptFinishHash(hash_handle.handle, out, static_cast<ULONG>(expected_len), 0u);
  return BCRYPT_SUCCESS(st) ? NS_WIN_CRYPTO_OK : NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
}

}  // namespace

extern "C" {

ns_win_crypto_status_t ns_win_crypto_random_bytes(uint8_t *out, size_t len) {
  if (len == 0u) return NS_WIN_CRYPTO_OK;
  if (out == nullptr) return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  NTSTATUS st = BCryptGenRandom(
      nullptr, out, static_cast<ULONG>(len), BCRYPT_USE_SYSTEM_PREFERRED_RNG);
  return BCRYPT_SUCCESS(st) ? NS_WIN_CRYPTO_OK : NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
}

ns_win_crypto_status_t ns_win_crypto_digest(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = 0u;
  const wchar_t *alg_id = hash_alg_id(alg, &dsize);
  if (alg_id == nullptr) return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out == nullptr || (data_len > 0u && data == nullptr)) return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  if (out_cap < dsize) return NS_WIN_CRYPTO_ERR_BUFFER_TOO_SMALL;

  AlgHandle alg_handle;
  NTSTATUS st = BCryptOpenAlgorithmProvider(&alg_handle.handle, alg_id, nullptr, 0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  st = BCryptHash(
      alg_handle.handle,
      nullptr,
      0u,
      const_cast<PUCHAR>(data),
      static_cast<ULONG>(data_len),
      out,
      static_cast<ULONG>(dsize));
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
  if (out_len != nullptr) *out_len = dsize;
  return NS_WIN_CRYPTO_OK;
}

ns_win_crypto_status_t ns_win_crypto_hmac(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = 0u;
  if (hash_alg_id(alg, &dsize) == nullptr) return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out == nullptr || (key_len > 0u && key == nullptr) || (data_len > 0u && data == nullptr)) {
    return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_cap < dsize) return NS_WIN_CRYPTO_ERR_BUFFER_TOO_SMALL;

  ns_win_crypto_status_t st = bcrypt_hmac_parts(alg, key, key_len, data, data_len, nullptr, 0u, nullptr, 0u, out, dsize);
  if (st == NS_WIN_CRYPTO_OK && out_len != nullptr) *out_len = dsize;
  return st;
}

ns_win_crypto_status_t ns_win_crypto_hmac_verify(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid) {
  size_t dsize = 0u;
  if (hash_alg_id(alg, &dsize) == nullptr) return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out_valid == nullptr || signature == nullptr) return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  if (signature_len != dsize) {
    *out_valid = 0;
    return NS_WIN_CRYPTO_OK;
  }
  uint8_t expected[64];
  ns_win_crypto_status_t st = bcrypt_hmac_parts(alg, key, key_len, data, data_len, nullptr, 0u, nullptr, 0u, expected, dsize);
  if (st != NS_WIN_CRYPTO_OK) {
    secure_zero(expected, sizeof(expected));
    return st;
  }
  *out_valid = constant_time_eq(expected, signature, dsize);
  secure_zero(expected, sizeof(expected));
  return NS_WIN_CRYPTO_OK;
}

ns_win_crypto_status_t ns_win_crypto_pbkdf2(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len) {
  size_t dsize = 0u;
  const wchar_t *alg_id = hash_alg_id(alg, &dsize);
  if (alg_id == nullptr) return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (iterations == 0u || (out_len > 0u && out == nullptr)) return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  if (out_len == 0u) return NS_WIN_CRYPTO_OK;

  AlgHandle alg_handle;
  NTSTATUS st = BCryptOpenAlgorithmProvider(
      &alg_handle.handle, alg_id, nullptr, BCRYPT_ALG_HANDLE_HMAC_FLAG);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  st = BCryptDeriveKeyPBKDF2(
      alg_handle.handle,
      const_cast<PUCHAR>(password),
      static_cast<ULONG>(password_len),
      const_cast<PUCHAR>(salt),
      static_cast<ULONG>(salt_len),
      static_cast<ULONGLONG>(iterations),
      out,
      static_cast<ULONG>(out_len),
      0u);
  return BCRYPT_SUCCESS(st) ? NS_WIN_CRYPTO_OK : NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
}

ns_win_crypto_status_t ns_win_crypto_hkdf(
    ns_win_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len) {
  size_t dsize = 0u;
  if (hash_alg_id(alg, &dsize) == nullptr) return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out_len > 255u * dsize) return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  if (out_len == 0u) return NS_WIN_CRYPTO_OK;
  if (out == nullptr) return NS_WIN_CRYPTO_ERR_INVALID_ARG;

  uint8_t zero_salt[64] = {};
  const uint8_t *eff_salt = (salt != nullptr && salt_len > 0u) ? salt : zero_salt;
  size_t eff_salt_len = (salt != nullptr && salt_len > 0u) ? salt_len : dsize;

  uint8_t prk[64] = {};
  ns_win_crypto_status_t st = bcrypt_hmac_parts(
      alg, eff_salt, eff_salt_len, ikm, ikm_len, nullptr, 0u, nullptr, 0u, prk, dsize);
  if (st != NS_WIN_CRYPTO_OK) {
    secure_zero(prk, sizeof(prk));
    return st;
  }

  uint8_t t_prev[64] = {};
  size_t t_prev_len = 0u;
  size_t generated = 0u;
  uint8_t counter = 1u;

  while (generated < out_len) {
    uint8_t t_curr[64] = {};
    st = bcrypt_hmac_parts(
        alg, prk, dsize, t_prev, t_prev_len, info, info_len, &counter, 1u, t_curr, dsize);
    if (st != NS_WIN_CRYPTO_OK) {
      secure_zero(prk, sizeof(prk));
      secure_zero(t_prev, sizeof(t_prev));
      secure_zero(t_curr, sizeof(t_curr));
      return st;
    }
    size_t take = out_len - generated;
    if (take > dsize) take = dsize;
    std::memcpy(out + generated, t_curr, take);
    std::memcpy(t_prev, t_curr, dsize);
    t_prev_len = dsize;
    generated += take;
    counter++;
    secure_zero(t_curr, sizeof(t_curr));
  }

  secure_zero(prk, sizeof(prk));
  secure_zero(t_prev, sizeof(t_prev));
  return NS_WIN_CRYPTO_OK;
}

ns_win_crypto_status_t ns_win_crypto_aes_gcm_encrypt(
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
    size_t tag_len) {
  if (key == nullptr || iv == nullptr || iv_len == 0u || tag == nullptr || tag_len < 12u || tag_len > 16u) {
    return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  }

  AlgHandle alg_handle;
  NTSTATUS st = BCryptOpenAlgorithmProvider(&alg_handle.handle, BCRYPT_AES_ALGORITHM, nullptr, 0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  st = BCryptSetProperty(
      alg_handle.handle,
      BCRYPT_CHAINING_MODE,
      reinterpret_cast<PUCHAR>(const_cast<wchar_t *>(BCRYPT_CHAIN_MODE_GCM)),
      static_cast<ULONG>(sizeof(BCRYPT_CHAIN_MODE_GCM)),
      0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  KeyHandle key_handle;
  st = BCryptGenerateSymmetricKey(
      alg_handle.handle,
      &key_handle.handle,
      nullptr,
      0u,
      const_cast<PUCHAR>(key),
      static_cast<ULONG>(key_len),
      0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO auth_info;
  BCRYPT_INIT_AUTH_MODE_INFO(auth_info);
  auth_info.pbNonce = const_cast<PUCHAR>(iv);
  auth_info.cbNonce = static_cast<ULONG>(iv_len);
  auth_info.pbAuthData = aad_len > 0u ? const_cast<PUCHAR>(aad) : nullptr;
  auth_info.cbAuthData = static_cast<ULONG>(aad_len);
  auth_info.pbTag = tag;
  auth_info.cbTag = static_cast<ULONG>(tag_len);

  ULONG cb_result = 0u;
  st = BCryptEncrypt(
      key_handle.handle,
      const_cast<PUCHAR>(plaintext),
      static_cast<ULONG>(plaintext_len),
      &auth_info,
      nullptr,
      0u,
      ciphertext,
      static_cast<ULONG>(plaintext_len),
      &cb_result,
      0u);
  return BCRYPT_SUCCESS(st) ? NS_WIN_CRYPTO_OK : NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;
}

ns_win_crypto_status_t ns_win_crypto_aes_gcm_decrypt(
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
    uint8_t *plaintext) {
  if (key == nullptr || iv == nullptr || iv_len == 0u || tag == nullptr || tag_len < 12u || tag_len > 16u) {
    return NS_WIN_CRYPTO_ERR_INVALID_ARG;
  }

  AlgHandle alg_handle;
  NTSTATUS st = BCryptOpenAlgorithmProvider(&alg_handle.handle, BCRYPT_AES_ALGORITHM, nullptr, 0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  st = BCryptSetProperty(
      alg_handle.handle,
      BCRYPT_CHAINING_MODE,
      reinterpret_cast<PUCHAR>(const_cast<wchar_t *>(BCRYPT_CHAIN_MODE_GCM)),
      static_cast<ULONG>(sizeof(BCRYPT_CHAIN_MODE_GCM)),
      0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  KeyHandle key_handle;
  st = BCryptGenerateSymmetricKey(
      alg_handle.handle,
      &key_handle.handle,
      nullptr,
      0u,
      const_cast<PUCHAR>(key),
      static_cast<ULONG>(key_len),
      0u);
  if (!BCRYPT_SUCCESS(st)) return NS_WIN_CRYPTO_ERR_BCRYPT_FAILED;

  BCRYPT_AUTHENTICATED_CIPHER_MODE_INFO auth_info;
  BCRYPT_INIT_AUTH_MODE_INFO(auth_info);
  auth_info.pbNonce = const_cast<PUCHAR>(iv);
  auth_info.cbNonce = static_cast<ULONG>(iv_len);
  auth_info.pbAuthData = aad_len > 0u ? const_cast<PUCHAR>(aad) : nullptr;
  auth_info.cbAuthData = static_cast<ULONG>(aad_len);
  auth_info.pbTag = const_cast<PUCHAR>(tag);
  auth_info.cbTag = static_cast<ULONG>(tag_len);

  ULONG cb_result = 0u;
  st = BCryptDecrypt(
      key_handle.handle,
      const_cast<PUCHAR>(ciphertext),
      static_cast<ULONG>(ciphertext_len),
      &auth_info,
      nullptr,
      0u,
      plaintext,
      static_cast<ULONG>(ciphertext_len),
      &cb_result,
      0u);
  if (!BCRYPT_SUCCESS(st)) {
    secure_zero(plaintext, ciphertext_len);
    return NS_WIN_CRYPTO_ERR_AUTH_FAILED;
  }
  return NS_WIN_CRYPTO_OK;
}

}  // extern "C"

#else

extern "C" {
ns_win_crypto_status_t ns_win_crypto_random_bytes(uint8_t *, size_t) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_digest(ns_win_crypto_hash_alg_t, const uint8_t *, size_t, uint8_t *, size_t, size_t *) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_hmac(ns_win_crypto_hash_alg_t, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t *, size_t, size_t *) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_hmac_verify(ns_win_crypto_hash_alg_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, int *) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_pbkdf2(ns_win_crypto_hash_alg_t, const uint8_t *, size_t, const uint8_t *, size_t, uint32_t, uint8_t *, size_t) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_hkdf(ns_win_crypto_hash_alg_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t *, size_t) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_aes_gcm_encrypt(const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t *, uint8_t *, size_t) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
ns_win_crypto_status_t ns_win_crypto_aes_gcm_decrypt(const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, const uint8_t *, size_t, uint8_t *) { return NS_WIN_CRYPTO_ERR_UNSUPPORTED_ALG; }
}  // extern "C"

#endif
