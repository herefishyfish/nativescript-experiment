#ifdef NS_WEB_CRYPTO_ENABLE_NAPI

#include "ns_web_crypto_ndk.h"

#include <node_api.h>
#include <stdlib.h>
#include <string.h>

static int parse_hash_alg(napi_env env, napi_value val, ns_crypto_hash_alg_t *out_alg) {
  char buf[16];
  size_t len = 0u;
  if (napi_get_value_string_utf8(env, val, buf, sizeof(buf), &len) != napi_ok) {
    return 0;
  }
  if (strcmp(buf, "SHA-256") == 0) {
    *out_alg = NS_CRYPTO_HASH_SHA256;
    return 1;
  }
  if (strcmp(buf, "SHA-384") == 0) {
    *out_alg = NS_CRYPTO_HASH_SHA384;
    return 1;
  }
  if (strcmp(buf, "SHA-512") == 0) {
    *out_alg = NS_CRYPTO_HASH_SHA512;
    return 1;
  }
  return 0;
}

static int get_bytes_view(napi_env env, napi_value val, const uint8_t **ptr, size_t *len) {
  bool is_ta = false;
  if (napi_is_typedarray(env, val, &is_ta) == napi_ok && is_ta) {
    napi_typedarray_type type;
    void *data = NULL;
    size_t byte_len = 0u;
    size_t byte_offset = 0u;
    napi_value ab;
    if (napi_get_typedarray_info(env, val, &type, &byte_len, &data, &ab, &byte_offset) == napi_ok) {
      size_t elem_size = 1u;
      if (type == napi_int16_array || type == napi_uint16_array) elem_size = 2u;
      else if (type == napi_int32_array || type == napi_uint32_array || type == napi_float32_array) elem_size = 4u;
      else if (type == napi_bigint64_array || type == napi_biguint64_array || type == napi_float64_array) elem_size = 8u;
      *ptr = (const uint8_t *)data;
      *len = byte_len * elem_size;
      return 1;
    }
  }
  bool is_ab = false;
  if (napi_is_arraybuffer(env, val, &is_ab) == napi_ok && is_ab) {
    void *data = NULL;
    if (napi_get_arraybuffer_info(env, val, &data, len) == napi_ok) {
      *ptr = (const uint8_t *)data;
      return 1;
    }
  }
  return 0;
}

static napi_value create_uint8_array(napi_env env, const uint8_t *src, size_t len) {
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, len, &buf, &ab) != napi_ok) {
    return NULL;
  }
  if (len > 0u && src != NULL && buf != NULL) {
    memcpy(buf, src, len);
  }
  napi_value ta = NULL;
  if (napi_create_typedarray(env, napi_uint8_array, len, ab, 0u, &ta) != napi_ok) {
    return NULL;
  }
  return ta;
}

static napi_value napi_random_bytes(napi_env env, napi_callback_info info) {
  size_t argc = 1u;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  uint32_t length = 0u;
  if (argc < 1u || napi_get_value_uint32(env, argv[0], &length) != napi_ok ||
      length > NS_CRYPTO_MAX_RANDOM_BYTES) {
    napi_throw_range_error(env, "QuotaExceededError", "Invalid randomBytes length.");
    return NULL;
  }
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, length, &buf, &ab) != napi_ok) {
    return NULL;
  }
  if (ns_crypto_random_bytes((uint8_t *)buf, length) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "CSPRNG entropy generation failed.");
    return NULL;
  }
  napi_value ta = NULL;
  napi_create_typedarray(env, napi_uint8_array, length, ab, 0u, &ta);
  return ta;
}

static napi_value napi_digest(napi_env env, napi_callback_info info) {
  size_t argc = 2u;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  ns_crypto_hash_alg_t alg;
  const uint8_t *data = NULL;
  size_t data_len = 0u;
  if (argc < 2u || !parse_hash_alg(env, argv[0], &alg) || !get_bytes_view(env, argv[1], &data, &data_len)) {
    napi_throw_type_error(env, "TypeError", "Invalid digest arguments.");
    return NULL;
  }
  uint8_t out[NS_CRYPTO_MAX_DIGEST_SIZE];
  size_t out_len = 0u;
  if (ns_crypto_digest(alg, data, data_len, out, sizeof(out), &out_len) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "Digest computation failed.");
    return NULL;
  }
  return create_uint8_array(env, out, out_len);
}

static napi_value napi_hmac(napi_env env, napi_callback_info info) {
  size_t argc = 3u;
  napi_value argv[3];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  ns_crypto_hash_alg_t alg;
  const uint8_t *key = NULL, *data = NULL;
  size_t key_len = 0u, data_len = 0u;
  if (argc < 3u || !parse_hash_alg(env, argv[0], &alg) ||
      !get_bytes_view(env, argv[1], &key, &key_len) ||
      !get_bytes_view(env, argv[2], &data, &data_len)) {
    napi_throw_type_error(env, "TypeError", "Invalid hmac arguments.");
    return NULL;
  }
  uint8_t out[NS_CRYPTO_MAX_DIGEST_SIZE];
  size_t out_len = 0u;
  if (ns_crypto_hmac(alg, key, key_len, data, data_len, out, sizeof(out), &out_len) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "HMAC computation failed.");
    return NULL;
  }
  return create_uint8_array(env, out, out_len);
}

static napi_value napi_hmac_verify(napi_env env, napi_callback_info info) {
  size_t argc = 4u;
  napi_value argv[4];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  ns_crypto_hash_alg_t alg;
  const uint8_t *key = NULL, *sig = NULL, *data = NULL;
  size_t key_len = 0u, sig_len = 0u, data_len = 0u;
  if (argc < 4u || !parse_hash_alg(env, argv[0], &alg) ||
      !get_bytes_view(env, argv[1], &key, &key_len) ||
      !get_bytes_view(env, argv[2], &sig, &sig_len) ||
      !get_bytes_view(env, argv[3], &data, &data_len)) {
    napi_throw_type_error(env, "TypeError", "Invalid hmacVerify arguments.");
    return NULL;
  }
  int valid = 0;
  if (ns_crypto_hmac_verify(alg, key, key_len, data, data_len, sig, sig_len, &valid) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "HMAC verification failed.");
    return NULL;
  }
  napi_value res = NULL;
  napi_get_boolean(env, valid != 0, &res);
  return res;
}

static napi_value napi_aes_gcm_encrypt(napi_env env, napi_callback_info info) {
  size_t argc = 5u;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  const uint8_t *key = NULL, *iv = NULL, *aad = NULL, *pt = NULL;
  size_t key_len = 0u, iv_len = 0u, aad_len = 0u, pt_len = 0u;
  uint32_t tag_len = 16u;
  if (argc < 5u ||
      !get_bytes_view(env, argv[0], &key, &key_len) ||
      !get_bytes_view(env, argv[1], &iv, &iv_len) ||
      !get_bytes_view(env, argv[2], &aad, &aad_len) ||
      napi_get_value_uint32(env, argv[3], &tag_len) != napi_ok ||
      !get_bytes_view(env, argv[4], &pt, &pt_len)) {
    napi_throw_type_error(env, "TypeError", "Invalid aesGcmEncrypt arguments.");
    return NULL;
  }
  size_t out_total = pt_len + tag_len;
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, out_total, &buf, &ab) != napi_ok) {
    return NULL;
  }
  uint8_t *out = (uint8_t *)buf;
  if (ns_crypto_aes_gcm_encrypt(key, key_len, iv, iv_len, aad, aad_len, pt, pt_len, out, out + pt_len, tag_len) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "AES-GCM encryption failed.");
    return NULL;
  }
  napi_value ta = NULL;
  napi_create_typedarray(env, napi_uint8_array, out_total, ab, 0u, &ta);
  return ta;
}

static napi_value napi_aes_gcm_decrypt(napi_env env, napi_callback_info info) {
  size_t argc = 5u;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  const uint8_t *key = NULL, *iv = NULL, *aad = NULL, *ct_tag = NULL;
  size_t key_len = 0u, iv_len = 0u, aad_len = 0u, ct_tag_len = 0u;
  uint32_t tag_len = 16u;
  if (argc < 5u ||
      !get_bytes_view(env, argv[0], &key, &key_len) ||
      !get_bytes_view(env, argv[1], &iv, &iv_len) ||
      !get_bytes_view(env, argv[2], &aad, &aad_len) ||
      napi_get_value_uint32(env, argv[3], &tag_len) != napi_ok ||
      !get_bytes_view(env, argv[4], &ct_tag, &ct_tag_len) ||
      ct_tag_len < tag_len) {
    napi_throw_type_error(env, "TypeError", "Invalid aesGcmDecrypt arguments.");
    return NULL;
  }
  size_t pt_len = ct_tag_len - tag_len;
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, pt_len, &buf, &ab) != napi_ok) {
    return NULL;
  }
  if (ns_crypto_aes_gcm_decrypt(key, key_len, iv, iv_len, aad, aad_len, ct_tag, pt_len, ct_tag + pt_len, tag_len, (uint8_t *)buf) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "AES-GCM authentication failed.");
    return NULL;
  }
  napi_value ta = NULL;
  napi_create_typedarray(env, napi_uint8_array, pt_len, ab, 0u, &ta);
  return ta;
}

static napi_value napi_pbkdf2(napi_env env, napi_callback_info info) {
  size_t argc = 5u;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  ns_crypto_hash_alg_t alg;
  const uint8_t *pw = NULL, *salt = NULL;
  size_t pw_len = 0u, salt_len = 0u;
  uint32_t iterations = 0u, out_len = 0u;
  if (argc < 5u || !parse_hash_alg(env, argv[0], &alg) ||
      !get_bytes_view(env, argv[1], &pw, &pw_len) ||
      !get_bytes_view(env, argv[2], &salt, &salt_len) ||
      napi_get_value_uint32(env, argv[3], &iterations) != napi_ok ||
      napi_get_value_uint32(env, argv[4], &out_len) != napi_ok) {
    napi_throw_type_error(env, "TypeError", "Invalid pbkdf2 arguments.");
    return NULL;
  }
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, out_len, &buf, &ab) != napi_ok) {
    return NULL;
  }
  if (ns_crypto_pbkdf2(alg, pw, pw_len, salt, salt_len, iterations, (uint8_t *)buf, out_len) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "PBKDF2 derivation failed.");
    return NULL;
  }
  napi_value ta = NULL;
  napi_create_typedarray(env, napi_uint8_array, out_len, ab, 0u, &ta);
  return ta;
}

static napi_value napi_hkdf(napi_env env, napi_callback_info info) {
  size_t argc = 5u;
  napi_value argv[5];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);
  ns_crypto_hash_alg_t alg;
  const uint8_t *ikm = NULL, *salt = NULL, *info_bytes = NULL;
  size_t ikm_len = 0u, salt_len = 0u, info_len = 0u;
  uint32_t out_len = 0u;
  if (argc < 5u || !parse_hash_alg(env, argv[0], &alg) ||
      !get_bytes_view(env, argv[1], &ikm, &ikm_len) ||
      !get_bytes_view(env, argv[2], &salt, &salt_len) ||
      !get_bytes_view(env, argv[3], &info_bytes, &info_len) ||
      napi_get_value_uint32(env, argv[4], &out_len) != napi_ok) {
    napi_throw_type_error(env, "TypeError", "Invalid hkdf arguments.");
    return NULL;
  }
  void *buf = NULL;
  napi_value ab = NULL;
  if (napi_create_arraybuffer(env, out_len, &buf, &ab) != napi_ok) {
    return NULL;
  }
  if (ns_crypto_hkdf(alg, ikm, ikm_len, salt, salt_len, info_bytes, info_len, (uint8_t *)buf, out_len) != NS_CRYPTO_OK) {
    napi_throw_error(env, "OperationError", "HKDF derivation failed.");
    return NULL;
  }
  napi_value ta = NULL;
  napi_create_typedarray(env, napi_uint8_array, out_len, ab, 0u, &ta);
  return ta;
}

static napi_value ns_web_crypto_napi_init(napi_env env, napi_value exports) {
  const napi_property_descriptor props[] = {
      {"randomBytes", NULL, napi_random_bytes, NULL, NULL, NULL, napi_default, NULL},
      {"digest", NULL, napi_digest, NULL, NULL, NULL, napi_default, NULL},
      {"hmac", NULL, napi_hmac, NULL, NULL, NULL, napi_default, NULL},
      {"hmacVerify", NULL, napi_hmac_verify, NULL, NULL, NULL, napi_default, NULL},
      {"aesGcmEncrypt", NULL, napi_aes_gcm_encrypt, NULL, NULL, NULL, napi_default, NULL},
      {"aesGcmDecrypt", NULL, napi_aes_gcm_decrypt, NULL, NULL, NULL, napi_default, NULL},
      {"pbkdf2", NULL, napi_pbkdf2, NULL, NULL, NULL, napi_default, NULL},
      {"hkdf", NULL, napi_hkdf, NULL, NULL, NULL, napi_default, NULL},
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

NAPI_MODULE(ns_web_crypto_ndk, ns_web_crypto_napi_init)

#endif /* NS_WEB_CRYPTO_ENABLE_NAPI */
