#include "ns_web_crypto_ndk.h"

#include <string.h>

/* -------------------------------------------------------------------------- */
/* AES-128/192/256 forward cipher (FIPS 197)                                  */
/* -------------------------------------------------------------------------- */

static const uint8_t AES_SBOX[256] = {
    0x63u, 0x7cu, 0x77u, 0x7bu, 0xf2u, 0x6bu, 0x6fu, 0xc5u, 0x30u, 0x01u, 0x67u, 0x2bu, 0xfeu, 0xd7u, 0xabu, 0x76u,
    0xcau, 0x82u, 0xc9u, 0x7du, 0xfau, 0x59u, 0x47u, 0xf0u, 0xadu, 0xd4u, 0xa2u, 0xafu, 0x9cu, 0xa4u, 0x72u, 0xc0u,
    0xb7u, 0xfdu, 0x93u, 0x26u, 0x36u, 0x3fu, 0xf7u, 0xccu, 0x34u, 0xa5u, 0xe5u, 0xf1u, 0x71u, 0xd8u, 0x31u, 0x15u,
    0x04u, 0xc7u, 0x23u, 0xc3u, 0x18u, 0x96u, 0x05u, 0x9au, 0x07u, 0x12u, 0x80u, 0xe2u, 0xebu, 0x27u, 0xb2u, 0x75u,
    0x09u, 0x83u, 0x2cu, 0x1au, 0x1bu, 0x6eu, 0x5au, 0xa0u, 0x52u, 0x3bu, 0xd6u, 0xb3u, 0x29u, 0xe3u, 0x2fu, 0x84u,
    0x53u, 0xd1u, 0x00u, 0xedu, 0x20u, 0xfcu, 0xb1u, 0x5bu, 0x6au, 0xcbu, 0xbeu, 0x39u, 0x4au, 0x4cu, 0x58u, 0xcfu,
    0xd0u, 0xefu, 0xaau, 0xfbu, 0x43u, 0x4du, 0x33u, 0x85u, 0x45u, 0xf9u, 0x02u, 0x7fu, 0x50u, 0x3cu, 0x9fu, 0xa8u,
    0x51u, 0xa3u, 0x40u, 0x8fu, 0x92u, 0x9du, 0x38u, 0xf5u, 0xbcu, 0xb6u, 0xdau, 0x21u, 0x10u, 0xffu, 0xf3u, 0xd2u,
    0xcdu, 0x0cu, 0x13u, 0xecu, 0x5fu, 0x97u, 0x44u, 0x17u, 0xc4u, 0xa7u, 0x7eu, 0x3du, 0x64u, 0x5du, 0x19u, 0x73u,
    0x60u, 0x81u, 0x4fu, 0xdcu, 0x22u, 0x2au, 0x90u, 0x88u, 0x46u, 0xeeu, 0xb8u, 0x14u, 0xdeu, 0x5eu, 0x0bu, 0xdbu,
    0xe0u, 0x32u, 0x3au, 0x0au, 0x49u, 0x06u, 0x24u, 0x5cu, 0xc2u, 0xd3u, 0xacu, 0x62u, 0x91u, 0x95u, 0xe4u, 0x79u,
    0xe7u, 0xc8u, 0x37u, 0x6du, 0x8du, 0xd5u, 0x4eu, 0xa9u, 0x6cu, 0x56u, 0xf4u, 0xeau, 0x65u, 0x7au, 0xaeu, 0x08u,
    0xbau, 0x78u, 0x25u, 0x2eu, 0x1cu, 0xa6u, 0xb4u, 0xc6u, 0xe8u, 0xddu, 0x74u, 0x1fu, 0x4bu, 0xbdu, 0x8bu, 0x8au,
    0x70u, 0x3eu, 0xb5u, 0x66u, 0x48u, 0x03u, 0xf6u, 0x0eu, 0x61u, 0x35u, 0x57u, 0xb9u, 0x86u, 0xc1u, 0x1du, 0x9eu,
    0xe1u, 0xf8u, 0x98u, 0x11u, 0x69u, 0xd9u, 0x8eu, 0x94u, 0x9bu, 0x1eu, 0x87u, 0xe9u, 0xceu, 0x55u, 0x28u, 0xdfu,
    0x8cu, 0xa1u, 0x89u, 0x0du, 0xbfu, 0xe6u, 0x42u, 0x68u, 0x41u, 0x99u, 0x2du, 0x0fu, 0xb0u, 0x54u, 0xbbu, 0x16u
};

static const uint8_t AES_RCON[11] = {
    0x00u, 0x01u, 0x02u, 0x04u, 0x08u, 0x10u, 0x20u, 0x40u, 0x80u, 0x1bu, 0x36u
};

typedef struct aes_ctx {
  uint8_t round_keys[240];
  size_t nr;
} aes_ctx_t;

static uint8_t xtime(uint8_t x) {
  return (uint8_t)((x << 1u) ^ (((x >> 7u) & 1u) * 0x1bu));
}

static int aes_set_key(aes_ctx_t *ctx, const uint8_t *key, size_t key_len) {
  size_t nk;
  if (key_len == 16u) {
    nk = 4u;
    ctx->nr = 10u;
  } else if (key_len == 24u) {
    nk = 6u;
    ctx->nr = 12u;
  } else if (key_len == 32u) {
    nk = 8u;
    ctx->nr = 14u;
  } else {
    return 0;
  }

  memcpy(ctx->round_keys, key, key_len);
  size_t total_words = 4u * (ctx->nr + 1u);

  for (size_t i = nk; i < total_words; ++i) {
    uint8_t tmp[4];
    memcpy(tmp, ctx->round_keys + (i - 1u) * 4u, 4u);
    if (i % nk == 0u) {
      uint8_t t = tmp[0];
      tmp[0] = (uint8_t)(AES_SBOX[tmp[1]] ^ AES_RCON[i / nk]);
      tmp[1] = AES_SBOX[tmp[2]];
      tmp[2] = AES_SBOX[tmp[3]];
      tmp[3] = AES_SBOX[t];
    } else if (nk > 6u && (i % nk) == 4u) {
      tmp[0] = AES_SBOX[tmp[0]];
      tmp[1] = AES_SBOX[tmp[1]];
      tmp[2] = AES_SBOX[tmp[2]];
      tmp[3] = AES_SBOX[tmp[3]];
    }
    for (size_t j = 0u; j < 4u; ++j) {
      ctx->round_keys[i * 4u + j] = (uint8_t)(ctx->round_keys[(i - nk) * 4u + j] ^ tmp[j]);
    }
  }
  return 1;
}

static void aes_add_round_key(uint8_t state[16], const uint8_t *rk) {
  for (size_t i = 0u; i < 16u; ++i) {
    state[i] ^= rk[i];
  }
}

static void aes_sub_bytes(uint8_t state[16]) {
  for (size_t i = 0u; i < 16u; ++i) {
    state[i] = AES_SBOX[state[i]];
  }
}

static void aes_shift_rows(uint8_t s[16]) {
  uint8_t t;
  t = s[1]; s[1] = s[5]; s[5] = s[9]; s[9] = s[13]; s[13] = t;
  t = s[2]; s[2] = s[10]; s[10] = t;
  t = s[6]; s[6] = s[14]; s[14] = t;
  t = s[15]; s[15] = s[11]; s[11] = s[7]; s[7] = s[3]; s[3] = t;
}

static void aes_mix_columns(uint8_t s[16]) {
  for (size_t col = 0u; col < 4u; ++col) {
    size_t i = col * 4u;
    uint8_t a0 = s[i];
    uint8_t a1 = s[i + 1u];
    uint8_t a2 = s[i + 2u];
    uint8_t a3 = s[i + 3u];
    uint8_t xr = (uint8_t)(a0 ^ a1 ^ a2 ^ a3);
    s[i]      = (uint8_t)(a0 ^ xr ^ xtime((uint8_t)(a0 ^ a1)));
    s[i + 1u] = (uint8_t)(a1 ^ xr ^ xtime((uint8_t)(a1 ^ a2)));
    s[i + 2u] = (uint8_t)(a2 ^ xr ^ xtime((uint8_t)(a2 ^ a3)));
    s[i + 3u] = (uint8_t)(a3 ^ xr ^ xtime((uint8_t)(a3 ^ a0)));
  }
}

static void aes_encrypt_block(const aes_ctx_t *ctx, const uint8_t in[16], uint8_t out[16]) {
  uint8_t state[16];
  memcpy(state, in, 16u);
  aes_add_round_key(state, ctx->round_keys);

  for (size_t round = 1u; round < ctx->nr; ++round) {
    aes_sub_bytes(state);
    aes_shift_rows(state);
    aes_mix_columns(state);
    aes_add_round_key(state, ctx->round_keys + round * 16u);
  }

  aes_sub_bytes(state);
  aes_shift_rows(state);
  aes_add_round_key(state, ctx->round_keys + ctx->nr * 16u);
  memcpy(out, state, 16u);
  ns_crypto_secure_zero(state, sizeof(state));
}

/* -------------------------------------------------------------------------- */
/* Constant-time GHASH in GF(2^128) (NIST SP 800-38D Algorithm 1)             */
/* -------------------------------------------------------------------------- */

static uint64_t gcm_load_be64(const uint8_t *p) {
  return ((uint64_t)p[0] << 56) | ((uint64_t)p[1] << 48) |
         ((uint64_t)p[2] << 40) | ((uint64_t)p[3] << 32) |
         ((uint64_t)p[4] << 24) | ((uint64_t)p[5] << 16) |
         ((uint64_t)p[6] << 8)  | ((uint64_t)p[7]);
}

static void gcm_store_be64(uint8_t *p, uint64_t v) {
  p[0] = (uint8_t)(v >> 56);
  p[1] = (uint8_t)(v >> 48);
  p[2] = (uint8_t)(v >> 40);
  p[3] = (uint8_t)(v >> 32);
  p[4] = (uint8_t)(v >> 24);
  p[5] = (uint8_t)(v >> 16);
  p[6] = (uint8_t)(v >> 8);
  p[7] = (uint8_t)(v);
}

static void gf128_mul(const uint8_t h[16], uint8_t y[16]) {
  uint64_t x_hi = gcm_load_be64(y);
  uint64_t x_lo = gcm_load_be64(y + 8u);
  uint64_t v_hi = gcm_load_be64(h);
  uint64_t v_lo = gcm_load_be64(h + 8u);
  uint64_t z_hi = 0u;
  uint64_t z_lo = 0u;

  for (size_t i = 0u; i < 64u; ++i) {
    uint64_t bit = (x_hi >> (63u - i)) & 1ULL;
    uint64_t mask = (uint64_t)0u - bit;
    z_hi ^= v_hi & mask;
    z_lo ^= v_lo & mask;

    uint64_t lsb = v_lo & 1ULL;
    uint64_t r_mask = (uint64_t)0u - lsb;
    v_lo = (v_lo >> 1u) | (v_hi << 63u);
    v_hi >>= 1u;
    v_hi ^= 0xe100000000000000ULL & r_mask;
  }

  for (size_t i = 0u; i < 64u; ++i) {
    uint64_t bit = (x_lo >> (63u - i)) & 1ULL;
    uint64_t mask = (uint64_t)0u - bit;
    z_hi ^= v_hi & mask;
    z_lo ^= v_lo & mask;

    uint64_t lsb = v_lo & 1ULL;
    uint64_t r_mask = (uint64_t)0u - lsb;
    v_lo = (v_lo >> 1u) | (v_hi << 63u);
    v_hi >>= 1u;
    v_hi ^= 0xe100000000000000ULL & r_mask;
  }

  gcm_store_be64(y, z_hi);
  gcm_store_be64(y + 8u, z_lo);
}

static void ghash_update(const uint8_t h[16], uint8_t acc[16], const uint8_t *data, size_t len) {
  size_t offset = 0u;
  while (offset + 16u <= len) {
    for (size_t i = 0u; i < 16u; ++i) {
      acc[i] ^= data[offset + i];
    }
    gf128_mul(h, acc);
    offset += 16u;
  }
  if (offset < len) {
    size_t rem = len - offset;
    for (size_t i = 0u; i < rem; ++i) {
      acc[i] ^= data[offset + i];
    }
    gf128_mul(h, acc);
  }
}

static void gcm_inc32(uint8_t ctr[16]) {
  uint32_t c = ((uint32_t)ctr[12] << 24) |
               ((uint32_t)ctr[13] << 16) |
               ((uint32_t)ctr[14] << 8) |
               ((uint32_t)ctr[15]);
  c += 1u;
  ctr[12] = (uint8_t)(c >> 24);
  ctr[13] = (uint8_t)(c >> 16);
  ctr[14] = (uint8_t)(c >> 8);
  ctr[15] = (uint8_t)(c);
}

static void gcm_derive_j0(const uint8_t h[16], const uint8_t *iv, size_t iv_len, uint8_t j0[16]) {
  memset(j0, 0, 16u);
  if (iv_len == 12u) {
    memcpy(j0, iv, 12u);
    j0[15] = 1u;
    return;
  }
  ghash_update(h, j0, iv, iv_len);
  uint8_t len_block[16];
  memset(len_block, 0, 8u);
  gcm_store_be64(len_block + 8u, (uint64_t)iv_len * 8ULL);
  ghash_update(h, j0, len_block, 16u);
}

static void gcm_gctr(
    const aes_ctx_t *aes,
    const uint8_t j0[16],
    const uint8_t *in,
    size_t len,
    uint8_t *out) {
  if (len == 0u) {
    return;
  }
  uint8_t cb[16];
  uint8_t ks[16];
  memcpy(cb, j0, 16u);

  size_t offset = 0u;
  while (offset < len) {
    gcm_inc32(cb);
    aes_encrypt_block(aes, cb, ks);
    size_t chunk = len - offset;
    if (chunk > 16u) {
      chunk = 16u;
    }
    for (size_t i = 0u; i < chunk; ++i) {
      out[offset + i] = (uint8_t)(in[offset + i] ^ ks[i]);
    }
    offset += chunk;
  }
  ns_crypto_secure_zero(cb, sizeof(cb));
  ns_crypto_secure_zero(ks, sizeof(ks));
}

static void gcm_compute_tag(
    const aes_ctx_t *aes,
    const uint8_t h[16],
    const uint8_t j0[16],
    const uint8_t *aad,
    size_t aad_len,
    const uint8_t *ciphertext,
    size_t ciphertext_len,
    uint8_t full_tag[16]) {
  uint8_t s[16];
  memset(s, 0, sizeof(s));
  if (aad_len > 0u) {
    ghash_update(h, s, aad, aad_len);
  }
  if (ciphertext_len > 0u) {
    ghash_update(h, s, ciphertext, ciphertext_len);
  }
  uint8_t len_block[16];
  gcm_store_be64(len_block, (uint64_t)aad_len * 8ULL);
  gcm_store_be64(len_block + 8u, (uint64_t)ciphertext_len * 8ULL);
  ghash_update(h, s, len_block, 16u);

  uint8_t e_j0[16];
  aes_encrypt_block(aes, j0, e_j0);
  for (size_t i = 0u; i < 16u; ++i) {
    full_tag[i] = (uint8_t)(s[i] ^ e_j0[i]);
  }
  ns_crypto_secure_zero(s, sizeof(s));
  ns_crypto_secure_zero(e_j0, sizeof(e_j0));
}

static int valid_gcm_tag_len(size_t tag_len) {
  return tag_len == 4u || tag_len == 8u || (tag_len >= 12u && tag_len <= 16u);
}

ns_crypto_status_t ns_crypto_aes_gcm_encrypt(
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
  if (key == NULL || iv == NULL || iv_len == 0u || tag == NULL ||
      !valid_gcm_tag_len(tag_len) ||
      (aad_len > 0u && aad == NULL) ||
      (plaintext_len > 0u && (plaintext == NULL || ciphertext == NULL))) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }

  aes_ctx_t aes;
  if (!aes_set_key(&aes, key, key_len)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }

  uint8_t zero_block[16];
  uint8_t h[16];
  uint8_t j0[16];
  uint8_t full_tag[16];
  memset(zero_block, 0, sizeof(zero_block));

  aes_encrypt_block(&aes, zero_block, h);
  gcm_derive_j0(h, iv, iv_len, j0);
  gcm_gctr(&aes, j0, plaintext, plaintext_len, ciphertext);
  gcm_compute_tag(&aes, h, j0, aad, aad_len, ciphertext, plaintext_len, full_tag);
  memcpy(tag, full_tag, tag_len);

  ns_crypto_secure_zero(&aes, sizeof(aes));
  ns_crypto_secure_zero(h, sizeof(h));
  ns_crypto_secure_zero(j0, sizeof(j0));
  ns_crypto_secure_zero(full_tag, sizeof(full_tag));
  return NS_CRYPTO_OK;
}

ns_crypto_status_t ns_crypto_aes_gcm_decrypt(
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
  if (key == NULL || iv == NULL || iv_len == 0u || tag == NULL ||
      !valid_gcm_tag_len(tag_len) ||
      (aad_len > 0u && aad == NULL) ||
      (ciphertext_len > 0u && (ciphertext == NULL || plaintext == NULL))) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }

  aes_ctx_t aes;
  if (!aes_set_key(&aes, key, key_len)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }

  uint8_t zero_block[16];
  uint8_t h[16];
  uint8_t j0[16];
  uint8_t expected_tag[16];
  memset(zero_block, 0, sizeof(zero_block));

  aes_encrypt_block(&aes, zero_block, h);
  gcm_derive_j0(h, iv, iv_len, j0);
  gcm_compute_tag(&aes, h, j0, aad, aad_len, ciphertext, ciphertext_len, expected_tag);

  int tag_ok = ns_crypto_constant_time_eq(expected_tag, tag, tag_len);
  ns_crypto_secure_zero(expected_tag, sizeof(expected_tag));

  if (!tag_ok) {
    if (plaintext != NULL && ciphertext_len > 0u) {
      ns_crypto_secure_zero(plaintext, ciphertext_len);
    }
    ns_crypto_secure_zero(&aes, sizeof(aes));
    ns_crypto_secure_zero(h, sizeof(h));
    ns_crypto_secure_zero(j0, sizeof(j0));
    return NS_CRYPTO_ERR_AUTH_FAILED;
  }

  gcm_gctr(&aes, j0, ciphertext, ciphertext_len, plaintext);
  ns_crypto_secure_zero(&aes, sizeof(aes));
  ns_crypto_secure_zero(h, sizeof(h));
  ns_crypto_secure_zero(j0, sizeof(j0));
  return NS_CRYPTO_OK;
}
