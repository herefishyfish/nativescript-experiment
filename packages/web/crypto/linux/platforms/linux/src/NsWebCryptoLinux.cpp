#include "NsWebCryptoLinux.h"

#include <cstring>
#include <mutex>

#if defined(__linux__)
#  include <dlfcn.h>
#  include <errno.h>
#  include <sys/random.h>
#endif

namespace {

/* OpenSSL opaque forward declarations (no compile-time OpenSSL header dependency) */
struct evp_md_st;
struct evp_cipher_st;
struct evp_cipher_ctx_st;
struct engine_st;

using EVP_MD = evp_md_st;
using EVP_CIPHER = evp_cipher_st;
using EVP_CIPHER_CTX = evp_cipher_ctx_st;
using ENGINE = engine_st;

/* Standard OpenSSL EVP_CTRL_GCM_* constants */
constexpr int kEvpCtrlGcmSetIvLen = 0x9;
constexpr int kEvpCtrlGcmGetTag = 0x10;
constexpr int kEvpCtrlGcmSetTag = 0x11;

struct OpenSslApi {
  bool loaded = false;
  void *handle = nullptr;

  const EVP_MD *(*evp_sha256)() = nullptr;
  const EVP_MD *(*evp_sha384)() = nullptr;
  const EVP_MD *(*evp_sha512)() = nullptr;
  int (*evp_digest)(const void *, size_t, unsigned char *, unsigned int *, const EVP_MD *, ENGINE *) = nullptr;
  unsigned char *(*hmac_fn)(const EVP_MD *, const void *, int, const unsigned char *, size_t, unsigned char *, unsigned int *) = nullptr;
  int (*pkcs5_pbkdf2_hmac)(const char *, int, const unsigned char *, int, int, const EVP_MD *, int, unsigned char *) = nullptr;
  int (*crypto_memcmp)(const void *, const void *, size_t) = nullptr;

  const EVP_CIPHER *(*evp_aes_128_gcm)() = nullptr;
  const EVP_CIPHER *(*evp_aes_192_gcm)() = nullptr;
  const EVP_CIPHER *(*evp_aes_256_gcm)() = nullptr;
  EVP_CIPHER_CTX *(*evp_cipher_ctx_new)() = nullptr;
  void (*evp_cipher_ctx_free)(EVP_CIPHER_CTX *) = nullptr;
  int (*evp_encrypt_init_ex)(EVP_CIPHER_CTX *, const EVP_CIPHER *, ENGINE *, const unsigned char *, const unsigned char *) = nullptr;
  int (*evp_encrypt_update)(EVP_CIPHER_CTX *, unsigned char *, int *, const unsigned char *, int) = nullptr;
  int (*evp_encrypt_final_ex)(EVP_CIPHER_CTX *, unsigned char *, int *) = nullptr;
  int (*evp_decrypt_init_ex)(EVP_CIPHER_CTX *, const EVP_CIPHER *, ENGINE *, const unsigned char *, const unsigned char *) = nullptr;
  int (*evp_decrypt_update)(EVP_CIPHER_CTX *, unsigned char *, int *, const unsigned char *, int) = nullptr;
  int (*evp_decrypt_final_ex)(EVP_CIPHER_CTX *, unsigned char *, int *) = nullptr;
  int (*evp_cipher_ctx_ctrl)(EVP_CIPHER_CTX *, int, int, void *) = nullptr;
};

template <typename Fn>
bool load_sym(void *handle, const char *name, Fn &target) {
#if defined(__linux__)
  void *sym = dlsym(handle, name);
  if (sym == nullptr) return false;
  target = reinterpret_cast<Fn>(sym);
  return true;
#else
  (void)handle;
  (void)name;
  (void)target;
  return false;
#endif
}

const OpenSslApi &openssl_api() {
  static OpenSslApi api;
  static std::once_flag once;
  std::call_once(once, []() {
#if defined(__linux__)
    void *h = dlopen("libcrypto.so.3", RTLD_LAZY | RTLD_LOCAL);
    if (h == nullptr) {
      h = dlopen("libcrypto.so.1.1", RTLD_LAZY | RTLD_LOCAL);
    }
    if (h == nullptr) {
      return;
    }
    bool ok =
        load_sym(h, "EVP_sha256", api.evp_sha256) &&
        load_sym(h, "EVP_sha384", api.evp_sha384) &&
        load_sym(h, "EVP_sha512", api.evp_sha512) &&
        load_sym(h, "EVP_Digest", api.evp_digest) &&
        load_sym(h, "HMAC", api.hmac_fn) &&
        load_sym(h, "PKCS5_PBKDF2_HMAC", api.pkcs5_pbkdf2_hmac) &&
        load_sym(h, "CRYPTO_memcmp", api.crypto_memcmp) &&
        load_sym(h, "EVP_aes_128_gcm", api.evp_aes_128_gcm) &&
        load_sym(h, "EVP_aes_192_gcm", api.evp_aes_192_gcm) &&
        load_sym(h, "EVP_aes_256_gcm", api.evp_aes_256_gcm) &&
        load_sym(h, "EVP_CIPHER_CTX_new", api.evp_cipher_ctx_new) &&
        load_sym(h, "EVP_CIPHER_CTX_free", api.evp_cipher_ctx_free) &&
        load_sym(h, "EVP_EncryptInit_ex", api.evp_encrypt_init_ex) &&
        load_sym(h, "EVP_EncryptUpdate", api.evp_encrypt_update) &&
        load_sym(h, "EVP_EncryptFinal_ex", api.evp_encrypt_final_ex) &&
        load_sym(h, "EVP_DecryptInit_ex", api.evp_decrypt_init_ex) &&
        load_sym(h, "EVP_DecryptUpdate", api.evp_decrypt_update) &&
        load_sym(h, "EVP_DecryptFinal_ex", api.evp_decrypt_final_ex) &&
        load_sym(h, "EVP_CIPHER_CTX_ctrl", api.evp_cipher_ctx_ctrl);
    if (!ok) {
      dlclose(h);
      return;
    }
    api.handle = h;
    api.loaded = true;
#endif
  });
  return api;
}

const EVP_MD *select_md(const OpenSslApi &api, ns_crypto_hash_alg_t alg) {
  switch (alg) {
    case NS_CRYPTO_HASH_SHA256:
      return api.evp_sha256();
    case NS_CRYPTO_HASH_SHA384:
      return api.evp_sha384();
    case NS_CRYPTO_HASH_SHA512:
      return api.evp_sha512();
    default:
      return nullptr;
  }
}

const EVP_CIPHER *select_gcm_cipher(const OpenSslApi &api, size_t key_len) {
  if (key_len == 16u) return api.evp_aes_128_gcm();
  if (key_len == 24u) return api.evp_aes_192_gcm();
  if (key_len == 32u) return api.evp_aes_256_gcm();
  return nullptr;
}

struct CipherCtxGuard {
  const OpenSslApi &api;
  EVP_CIPHER_CTX *ctx;
  CipherCtxGuard(const OpenSslApi &a) : api(a), ctx(a.evp_cipher_ctx_new()) {}
  ~CipherCtxGuard() {
    if (ctx != nullptr) {
      api.evp_cipher_ctx_free(ctx);
    }
  }
  CipherCtxGuard(const CipherCtxGuard &) = delete;
  CipherCtxGuard &operator=(const CipherCtxGuard &) = delete;
};

}  // namespace

extern "C" {

int ns_linux_crypto_using_openssl(void) {
  return openssl_api().loaded ? 1 : 0;
}

ns_crypto_status_t ns_linux_crypto_random_bytes(uint8_t *out, size_t len) {
  /* Delegates directly to getrandom(2) with /dev/urandom fallback in shared C11 core */
  return ns_crypto_random_bytes(out, len);
}

ns_crypto_status_t ns_linux_crypto_digest(
    ns_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out == nullptr || (data_len > 0u && data == nullptr)) return NS_CRYPTO_ERR_INVALID_ARG;
  if (out_cap < dsize) return NS_CRYPTO_ERR_BUFFER_TOO_SMALL;

  const OpenSslApi &api = openssl_api();
  if (api.loaded) {
    const EVP_MD *md = select_md(api, alg);
    unsigned int written = 0u;
    if (md != nullptr && api.evp_digest(data, data_len, out, &written, md, nullptr) == 1) {
      if (out_len != nullptr) *out_len = written;
      return NS_CRYPTO_OK;
    }
  }
  return ns_crypto_digest(alg, data, data_len, out, out_cap, out_len);
}

ns_crypto_status_t ns_linux_crypto_hmac(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out == nullptr || (key_len > 0u && key == nullptr) || (data_len > 0u && data == nullptr)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_cap < dsize) return NS_CRYPTO_ERR_BUFFER_TOO_SMALL;

  const OpenSslApi &api = openssl_api();
  if (api.loaded) {
    const EVP_MD *md = select_md(api, alg);
    unsigned int written = 0u;
    if (md != nullptr &&
        api.hmac_fn(md, key, static_cast<int>(key_len), data, data_len, out, &written) != nullptr) {
      if (out_len != nullptr) *out_len = written;
      return NS_CRYPTO_OK;
    }
  }
  return ns_crypto_hmac(alg, key, key_len, data, data_len, out, out_cap, out_len);
}

ns_crypto_status_t ns_linux_crypto_hmac_verify(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (out_valid == nullptr || signature == nullptr) return NS_CRYPTO_ERR_INVALID_ARG;
  if (signature_len != dsize) {
    *out_valid = 0;
    return NS_CRYPTO_OK;
  }
  uint8_t expected[NS_CRYPTO_MAX_DIGEST_SIZE];
  size_t expected_len = 0u;
  ns_crypto_status_t st = ns_linux_crypto_hmac(
      alg, key, key_len, data, data_len, expected, sizeof(expected), &expected_len);
  if (st != NS_CRYPTO_OK) {
    ns_crypto_secure_zero(expected, sizeof(expected));
    return st;
  }
  const OpenSslApi &api = openssl_api();
  *out_valid = api.loaded
      ? (api.crypto_memcmp(expected, signature, dsize) == 0 ? 1 : 0)
      : ns_crypto_constant_time_eq(expected, signature, dsize);
  ns_crypto_secure_zero(expected, sizeof(expected));
  return NS_CRYPTO_OK;
}

ns_crypto_status_t ns_linux_crypto_pbkdf2(
    ns_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  if (iterations == 0u || (out_len > 0u && out == nullptr)) return NS_CRYPTO_ERR_INVALID_ARG;
  if (out_len == 0u) return NS_CRYPTO_OK;

  const OpenSslApi &api = openssl_api();
  if (api.loaded) {
    const EVP_MD *md = select_md(api, alg);
    if (md != nullptr &&
        api.pkcs5_pbkdf2_hmac(
            reinterpret_cast<const char *>(password),
            static_cast<int>(password_len),
            salt,
            static_cast<int>(salt_len),
            static_cast<int>(iterations),
            md,
            static_cast<int>(out_len),
            out) == 1) {
      return NS_CRYPTO_OK;
    }
  }
  return ns_crypto_pbkdf2(alg, password, password_len, salt, salt_len, iterations, out, out_len);
}

ns_crypto_status_t ns_linux_crypto_hkdf(
    ns_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len) {
  return ns_crypto_hkdf(alg, ikm, ikm_len, salt, salt_len, info, info_len, out, out_len);
}

ns_crypto_status_t ns_linux_crypto_aes_gcm_encrypt(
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
  const OpenSslApi &api = openssl_api();
  if (api.loaded && key != nullptr && iv != nullptr && iv_len > 0u && tag != nullptr &&
      (tag_len == 4u || tag_len == 8u || (tag_len >= 12u && tag_len <= 16u))) {
    const EVP_CIPHER *cipher = select_gcm_cipher(api, key_len);
    if (cipher != nullptr) {
      CipherCtxGuard guard(api);
      int len = 0;
      int ok = guard.ctx != nullptr &&
          api.evp_encrypt_init_ex(guard.ctx, cipher, nullptr, nullptr, nullptr) == 1 &&
          api.evp_cipher_ctx_ctrl(guard.ctx, kEvpCtrlGcmSetIvLen, static_cast<int>(iv_len), nullptr) == 1 &&
          api.evp_encrypt_init_ex(guard.ctx, nullptr, nullptr, key, iv) == 1;
      if (ok && aad_len > 0u) {
        ok = api.evp_encrypt_update(guard.ctx, nullptr, &len, aad, static_cast<int>(aad_len)) == 1;
      }
      if (ok && plaintext_len > 0u) {
        ok = api.evp_encrypt_update(guard.ctx, ciphertext, &len, plaintext, static_cast<int>(plaintext_len)) == 1;
      }
      int final_len = 0;
      if (ok) {
        ok = api.evp_encrypt_final_ex(guard.ctx, ciphertext + len, &final_len) == 1 &&
             api.evp_cipher_ctx_ctrl(guard.ctx, kEvpCtrlGcmGetTag, static_cast<int>(tag_len), tag) == 1;
      }
      if (ok) {
        return NS_CRYPTO_OK;
      }
    }
  }
  return ns_crypto_aes_gcm_encrypt(
      key, key_len, iv, iv_len, aad, aad_len, plaintext, plaintext_len, ciphertext, tag, tag_len);
}

ns_crypto_status_t ns_linux_crypto_aes_gcm_decrypt(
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
  const OpenSslApi &api = openssl_api();
  if (api.loaded && key != nullptr && iv != nullptr && iv_len > 0u && tag != nullptr &&
      (tag_len == 4u || tag_len == 8u || (tag_len >= 12u && tag_len <= 16u))) {
    const EVP_CIPHER *cipher = select_gcm_cipher(api, key_len);
    if (cipher != nullptr) {
      CipherCtxGuard guard(api);
      int len = 0;
      int ok = guard.ctx != nullptr &&
          api.evp_decrypt_init_ex(guard.ctx, cipher, nullptr, nullptr, nullptr) == 1 &&
          api.evp_cipher_ctx_ctrl(guard.ctx, kEvpCtrlGcmSetIvLen, static_cast<int>(iv_len), nullptr) == 1 &&
          api.evp_decrypt_init_ex(guard.ctx, nullptr, nullptr, key, iv) == 1;
      if (ok && aad_len > 0u) {
        ok = api.evp_decrypt_update(guard.ctx, nullptr, &len, aad, static_cast<int>(aad_len)) == 1;
      }
      if (ok && ciphertext_len > 0u) {
        ok = api.evp_decrypt_update(guard.ctx, plaintext, &len, ciphertext, static_cast<int>(ciphertext_len)) == 1;
      }
      if (ok) {
        ok = api.evp_cipher_ctx_ctrl(
                 guard.ctx, kEvpCtrlGcmSetTag, static_cast<int>(tag_len), const_cast<uint8_t *>(tag)) == 1;
      }
      int final_len = 0;
      if (ok && api.evp_decrypt_final_ex(guard.ctx, plaintext + len, &final_len) == 1) {
        return NS_CRYPTO_OK;
      }
      if (plaintext != nullptr && ciphertext_len > 0u) {
        ns_crypto_secure_zero(plaintext, ciphertext_len);
      }
      return NS_CRYPTO_ERR_AUTH_FAILED;
    }
  }
  return ns_crypto_aes_gcm_decrypt(
      key, key_len, iv, iv_len, aad, aad_len, ciphertext, ciphertext_len, tag, tag_len, plaintext);
}

}  // extern "C"
