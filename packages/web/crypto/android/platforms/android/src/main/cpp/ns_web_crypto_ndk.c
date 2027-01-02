#define _DEFAULT_SOURCE
#include "ns_web_crypto_ndk.h"

#include <errno.h>
#include <fcntl.h>
#include <string.h>

#if defined(__linux__) || defined(__ANDROID__)
#  include <sys/random.h>
#  include <unistd.h>
#elif defined(__APPLE__) || defined(__FreeBSD__) || defined(__OpenBSD__)
#  include <unistd.h>
#endif

/* -------------------------------------------------------------------------- */
/* Utility primitives                                                         */
/* -------------------------------------------------------------------------- */

void ns_crypto_secure_zero(void *ptr, size_t len) {
  if (ptr == NULL || len == 0u) {
    return;
  }
  volatile uint8_t *p = (volatile uint8_t *)ptr;
  while (len-- > 0u) {
    *p++ = 0u;
  }
}

int ns_crypto_constant_time_eq(const uint8_t *a, const uint8_t *b, size_t len) {
  if (a == NULL || b == NULL) {
    return 0;
  }
  volatile uint8_t diff = 0u;
  for (size_t i = 0u; i < len; ++i) {
    diff = (uint8_t)(diff | (uint8_t)(a[i] ^ b[i]));
  }
  return diff == 0u ? 1 : 0;
}

size_t ns_crypto_hash_digest_size(ns_crypto_hash_alg_t alg) {
  switch (alg) {
    case NS_CRYPTO_HASH_SHA256:
      return NS_CRYPTO_SHA256_DIGEST_SIZE;
    case NS_CRYPTO_HASH_SHA384:
      return NS_CRYPTO_SHA384_DIGEST_SIZE;
    case NS_CRYPTO_HASH_SHA512:
      return NS_CRYPTO_SHA512_DIGEST_SIZE;
    default:
      return 0u;
  }
}

static size_t hash_block_size(ns_crypto_hash_alg_t alg) {
  switch (alg) {
    case NS_CRYPTO_HASH_SHA256:
      return 64u;
    case NS_CRYPTO_HASH_SHA384:
    case NS_CRYPTO_HASH_SHA512:
      return 128u;
    default:
      return 0u;
  }
}

/* -------------------------------------------------------------------------- */
/* CSPRNG: getrandom(2) with /dev/urandom fallback                            */
/* -------------------------------------------------------------------------- */

static ns_crypto_status_t read_urandom(uint8_t *out, size_t len) {
#if defined(__linux__) || defined(__ANDROID__) || defined(__APPLE__) || defined(__unix__)
  int fd = open("/dev/urandom", O_RDONLY | O_CLOEXEC);
  if (fd < 0) {
    return NS_CRYPTO_ERR_ENTROPY_FAILED;
  }
  size_t filled = 0u;
  while (filled < len) {
    ssize_t n = read(fd, out + filled, len - filled);
    if (n < 0) {
      if (errno == EINTR) {
        continue;
      }
      close(fd);
      return NS_CRYPTO_ERR_ENTROPY_FAILED;
    }
    if (n == 0) {
      close(fd);
      return NS_CRYPTO_ERR_ENTROPY_FAILED;
    }
    filled += (size_t)n;
  }
  close(fd);
  return NS_CRYPTO_OK;
#else
  (void)out;
  (void)len;
  return NS_CRYPTO_ERR_ENTROPY_FAILED;
#endif
}

ns_crypto_status_t ns_crypto_random_bytes(uint8_t *out, size_t len) {
  if (len == 0u) {
    return NS_CRYPTO_OK;
  }
  if (out == NULL) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }

#if defined(__linux__) || defined(__ANDROID__)
  size_t filled = 0u;
  while (filled < len) {
    ssize_t n = getrandom(out + filled, len - filled, 0u);
    if (n < 0) {
      if (errno == EINTR) {
        continue;
      }
      if (errno == ENOSYS || errno == EPERM) {
        return read_urandom(out + filled, len - filled);
      }
      return NS_CRYPTO_ERR_ENTROPY_FAILED;
    }
    filled += (size_t)n;
  }
  return NS_CRYPTO_OK;
#else
  return read_urandom(out, len);
#endif
}

/* -------------------------------------------------------------------------- */
/* SHA-256 (FIPS 180-4)                                                       */
/* -------------------------------------------------------------------------- */

static uint32_t load_be32(const uint8_t *p) {
  return ((uint32_t)p[0] << 24) |
         ((uint32_t)p[1] << 16) |
         ((uint32_t)p[2] << 8) |
         ((uint32_t)p[3]);
}

static void store_be32(uint8_t *p, uint32_t v) {
  p[0] = (uint8_t)(v >> 24);
  p[1] = (uint8_t)(v >> 16);
  p[2] = (uint8_t)(v >> 8);
  p[3] = (uint8_t)(v);
}

static uint64_t load_be64(const uint8_t *p) {
  return ((uint64_t)p[0] << 56) | ((uint64_t)p[1] << 48) |
         ((uint64_t)p[2] << 40) | ((uint64_t)p[3] << 32) |
         ((uint64_t)p[4] << 24) | ((uint64_t)p[5] << 16) |
         ((uint64_t)p[6] << 8)  | ((uint64_t)p[7]);
}

static void store_be64(uint8_t *p, uint64_t v) {
  p[0] = (uint8_t)(v >> 56);
  p[1] = (uint8_t)(v >> 48);
  p[2] = (uint8_t)(v >> 40);
  p[3] = (uint8_t)(v >> 32);
  p[4] = (uint8_t)(v >> 24);
  p[5] = (uint8_t)(v >> 16);
  p[6] = (uint8_t)(v >> 8);
  p[7] = (uint8_t)(v);
}

static uint32_t rotr32(uint32_t x, uint32_t n) {
  return (x >> n) | (x << (32u - n));
}

static uint64_t rotr64(uint64_t x, uint64_t n) {
  return (x >> n) | (x << (64u - n));
}

static const uint32_t SHA256_K[64] = {
    0x428a2f98u, 0x71374491u, 0xb5c0fbcfu, 0xe9b5dba5u,
    0x3956c25bu, 0x59f111f1u, 0x923f82a4u, 0xab1c5ed5u,
    0xd807aa98u, 0x12835b01u, 0x243185beu, 0x550c7dc3u,
    0x72be5d74u, 0x80deb1feu, 0x9bdc06a7u, 0xc19bf174u,
    0xe49b69c1u, 0xefbe4786u, 0x0fc19dc6u, 0x240ca1ccu,
    0x2de92c6fu, 0x4a7484aau, 0x5cb0a9dcu, 0x76f988dau,
    0x983e5152u, 0xa831c66du, 0xb00327c8u, 0xbf597fc7u,
    0xc6e00bf3u, 0xd5a79147u, 0x06ca6351u, 0x14292967u,
    0x27b70a85u, 0x2e1b2138u, 0x4d2c6dfcu, 0x53380d13u,
    0x650a7354u, 0x766a0abbu, 0x81c2c92eu, 0x92722c85u,
    0xa2bfe8a1u, 0xa81a664bu, 0xc24b8b70u, 0xc76c51a3u,
    0xd192e819u, 0xd6990624u, 0xf40e3585u, 0x106aa070u,
    0x19a4c116u, 0x1e376c08u, 0x2748774cu, 0x34b0bcb5u,
    0x391c0cb3u, 0x4ed8aa4au, 0x5b9cca4fu, 0x682e6ff3u,
    0x748f82eeu, 0x78a5636fu, 0x84c87814u, 0x8cc70208u,
    0x90befffau, 0xa4506cebu, 0xbef9a3f7u, 0xc67178f2u
};

typedef struct sha256_ctx {
  uint32_t state[8];
  uint64_t total_bytes;
  uint8_t buf[64];
  size_t buf_len;
} sha256_ctx_t;

static void sha256_init(sha256_ctx_t *ctx) {
  ctx->state[0] = 0x6a09e667u;
  ctx->state[1] = 0xbb67ae85u;
  ctx->state[2] = 0x3c6ef372u;
  ctx->state[3] = 0xa54ff53au;
  ctx->state[4] = 0x510e527fu;
  ctx->state[5] = 0x9b05688cu;
  ctx->state[6] = 0x1f83d9abu;
  ctx->state[7] = 0x5be0cd19u;
  ctx->total_bytes = 0u;
  ctx->buf_len = 0u;
}

static void sha256_compress(sha256_ctx_t *ctx, const uint8_t block[64]) {
  uint32_t w[64];
  for (size_t i = 0u; i < 16u; ++i) {
    w[i] = load_be32(block + i * 4u);
  }
  for (size_t i = 16u; i < 64u; ++i) {
    uint32_t s0 = rotr32(w[i - 15u], 7u) ^ rotr32(w[i - 15u], 18u) ^ (w[i - 15u] >> 3u);
    uint32_t s1 = rotr32(w[i - 2u], 17u) ^ rotr32(w[i - 2u], 19u) ^ (w[i - 2u] >> 10u);
    w[i] = w[i - 16u] + s0 + w[i - 7u] + s1;
  }

  uint32_t a = ctx->state[0];
  uint32_t b = ctx->state[1];
  uint32_t c = ctx->state[2];
  uint32_t d = ctx->state[3];
  uint32_t e = ctx->state[4];
  uint32_t f = ctx->state[5];
  uint32_t g = ctx->state[6];
  uint32_t h = ctx->state[7];

  for (size_t i = 0u; i < 64u; ++i) {
    uint32_t S1 = rotr32(e, 6u) ^ rotr32(e, 11u) ^ rotr32(e, 25u);
    uint32_t ch = (e & f) ^ ((~e) & g);
    uint32_t temp1 = h + S1 + ch + SHA256_K[i] + w[i];
    uint32_t S0 = rotr32(a, 2u) ^ rotr32(a, 13u) ^ rotr32(a, 22u);
    uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
    uint32_t temp2 = S0 + maj;

    h = g;
    g = f;
    f = e;
    e = d + temp1;
    d = c;
    c = b;
    b = a;
    a = temp1 + temp2;
  }

  ctx->state[0] += a;
  ctx->state[1] += b;
  ctx->state[2] += c;
  ctx->state[3] += d;
  ctx->state[4] += e;
  ctx->state[5] += f;
  ctx->state[6] += g;
  ctx->state[7] += h;
  ns_crypto_secure_zero(w, sizeof(w));
}

static void sha256_update(sha256_ctx_t *ctx, const uint8_t *data, size_t len) {
  if (len == 0u) {
    return;
  }
  ctx->total_bytes += (uint64_t)len;
  size_t offset = 0u;

  if (ctx->buf_len > 0u) {
    size_t take = 64u - ctx->buf_len;
    if (take > len) {
      take = len;
    }
    memcpy(ctx->buf + ctx->buf_len, data, take);
    ctx->buf_len += take;
    offset += take;
    if (ctx->buf_len == 64u) {
      sha256_compress(ctx, ctx->buf);
      ctx->buf_len = 0u;
    }
  }

  while (offset + 64u <= len) {
    sha256_compress(ctx, data + offset);
    offset += 64u;
  }

  if (offset < len) {
    size_t rem = len - offset;
    memcpy(ctx->buf, data + offset, rem);
    ctx->buf_len = rem;
  }
}

static void sha256_final(sha256_ctx_t *ctx, uint8_t out[32]) {
  uint64_t bit_len = ctx->total_bytes * 8u;
  ctx->buf[ctx->buf_len++] = 0x80u;
  if (ctx->buf_len > 56u) {
    memset(ctx->buf + ctx->buf_len, 0, 64u - ctx->buf_len);
    sha256_compress(ctx, ctx->buf);
    ctx->buf_len = 0u;
  }
  memset(ctx->buf + ctx->buf_len, 0, 56u - ctx->buf_len);
  store_be64(ctx->buf + 56u, bit_len);
  sha256_compress(ctx, ctx->buf);
  for (size_t i = 0u; i < 8u; ++i) {
    store_be32(out + i * 4u, ctx->state[i]);
  }
  ns_crypto_secure_zero(ctx, sizeof(*ctx));
}

/* -------------------------------------------------------------------------- */
/* SHA-384 / SHA-512 (FIPS 180-4)                                             */
/* -------------------------------------------------------------------------- */

static const uint64_t SHA512_K[80] = {
    0x428a2f98d728ae22ULL, 0x7137449123ef65cdULL, 0xb5c0fbcfec4d3b2fULL, 0xe9b5dba58189dbbcULL,
    0x3956c25bf348b538ULL, 0x59f111f1b605d019ULL, 0x923f82a4af194f9bULL, 0xab1c5ed5da6d8118ULL,
    0xd807aa98a3030242ULL, 0x12835b0145706fbeULL, 0x243185be4ee4b28cULL, 0x550c7dc3d5ffb4e2ULL,
    0x72be5d74f27b896fULL, 0x80deb1fe3b1696b1ULL, 0x9bdc06a725c71235ULL, 0xc19bf174cf692694ULL,
    0xe49b69c19ef14ad2ULL, 0xefbe4786384f25e3ULL, 0x0fc19dc68b8cd5b5ULL, 0x240ca1cc77ac9c65ULL,
    0x2de92c6f592b0275ULL, 0x4a7484aa6ea6e483ULL, 0x5cb0a9dcbd41fbd4ULL, 0x76f988da831153b5ULL,
    0x983e5152ee66dfabULL, 0xa831c66d2db43210ULL, 0xb00327c898fb213fULL, 0xbf597fc7beef0ee4ULL,
    0xc6e00bf33da88fc2ULL, 0xd5a79147930aa725ULL, 0x06ca6351e003826fULL, 0x142929670a0e6e70ULL,
    0x27b70a8546d22ffcULL, 0x2e1b21385c26c926ULL, 0x4d2c6dfc5ac42aedULL, 0x53380d139d95b3dfULL,
    0x650a73548baf63deULL, 0x766a0abb3c77b2a8ULL, 0x81c2c92e47edaee6ULL, 0x92722c851482353bULL,
    0xa2bfe8a14cf10364ULL, 0xa81a664bbc423001ULL, 0xc24b8b70d0f89791ULL, 0xc76c51a30654be30ULL,
    0xd192e819d6ef5218ULL, 0xd69906245565a910ULL, 0xf40e35855771202aULL, 0x106aa07032bbd1b8ULL,
    0x19a4c116b8d2d0c8ULL, 0x1e376c085141ab53ULL, 0x2748774cdf8eeb99ULL, 0x34b0bcb5e19b48a8ULL,
    0x391c0cb3c5c95a63ULL, 0x4ed8aa4ae3418acbULL, 0x5b9cca4f7763e373ULL, 0x682e6ff3d6b2b8a3ULL,
    0x748f82ee5defb2fcULL, 0x78a5636f43172f60ULL, 0x84c87814a1f0ab72ULL, 0x8cc702081a6439ecULL,
    0x90befffa23631e28ULL, 0xa4506cebde82bde9ULL, 0xbef9a3f7b2c67915ULL, 0xc67178f2e372532bULL,
    0xca273eceea26619cULL, 0xd186b8c721c0c207ULL, 0xeada7dd6cde0eb1eULL, 0xf57d4f7fee6ed178ULL,
    0x06f067aa72176fbaULL, 0x0a637dc5a2c898a6ULL, 0x113f9804bef90daeULL, 0x1b710b35131c471bULL,
    0x28db77f523047d84ULL, 0x32caab7b40c72493ULL, 0x3c9ebe0a15c9bebcULL, 0x431d67c49c100d4cULL,
    0x4cc5d4becb3e42b6ULL, 0x597f299cfc657e2aULL, 0x5fcb6fab3ad6faecULL, 0x6c44198c4a475817ULL
};

typedef struct sha512_ctx {
  uint64_t state[8];
  uint64_t total_bytes;
  uint8_t buf[128];
  size_t buf_len;
  int is_384;
} sha512_ctx_t;

static void sha512_init(sha512_ctx_t *ctx, int is_384) {
  if (is_384) {
    ctx->state[0] = 0xcbbb9d5dc1059ed8ULL;
    ctx->state[1] = 0x629a292a367cd507ULL;
    ctx->state[2] = 0x9159015a3070dd17ULL;
    ctx->state[3] = 0x152fecd8f70e5939ULL;
    ctx->state[4] = 0x67332667ffc00b31ULL;
    ctx->state[5] = 0x8eb44a8768581511ULL;
    ctx->state[6] = 0xdb0c2e0d64f98fa7ULL;
    ctx->state[7] = 0x47b5481dbefa4fa4ULL;
  } else {
    ctx->state[0] = 0x6a09e667f3bcc908ULL;
    ctx->state[1] = 0xbb67ae8584caa73bULL;
    ctx->state[2] = 0x3c6ef372fe94f82bULL;
    ctx->state[3] = 0xa54ff53a5f1d36f1ULL;
    ctx->state[4] = 0x510e527fade682d1ULL;
    ctx->state[5] = 0x9b05688c2b3e6c1fULL;
    ctx->state[6] = 0x1f83d9abfb41bd6bULL;
    ctx->state[7] = 0x5be0cd19137e2179ULL;
  }
  ctx->total_bytes = 0u;
  ctx->buf_len = 0u;
  ctx->is_384 = is_384;
}

static void sha512_compress(sha512_ctx_t *ctx, const uint8_t block[128]) {
  uint64_t w[80];
  for (size_t i = 0u; i < 16u; ++i) {
    w[i] = load_be64(block + i * 8u);
  }
  for (size_t i = 16u; i < 80u; ++i) {
    uint64_t s0 = rotr64(w[i - 15u], 1u) ^ rotr64(w[i - 15u], 8u) ^ (w[i - 15u] >> 7u);
    uint64_t s1 = rotr64(w[i - 2u], 19u) ^ rotr64(w[i - 2u], 61u) ^ (w[i - 2u] >> 6u);
    w[i] = w[i - 16u] + s0 + w[i - 7u] + s1;
  }

  uint64_t a = ctx->state[0];
  uint64_t b = ctx->state[1];
  uint64_t c = ctx->state[2];
  uint64_t d = ctx->state[3];
  uint64_t e = ctx->state[4];
  uint64_t f = ctx->state[5];
  uint64_t g = ctx->state[6];
  uint64_t h = ctx->state[7];

  for (size_t i = 0u; i < 80u; ++i) {
    uint64_t S1 = rotr64(e, 14u) ^ rotr64(e, 18u) ^ rotr64(e, 41u);
    uint64_t ch = (e & f) ^ ((~e) & g);
    uint64_t temp1 = h + S1 + ch + SHA512_K[i] + w[i];
    uint64_t S0 = rotr64(a, 28u) ^ rotr64(a, 34u) ^ rotr64(a, 39u);
    uint64_t maj = (a & b) ^ (a & c) ^ (b & c);
    uint64_t temp2 = S0 + maj;

    h = g;
    g = f;
    f = e;
    e = d + temp1;
    d = c;
    c = b;
    b = a;
    a = temp1 + temp2;
  }

  ctx->state[0] += a;
  ctx->state[1] += b;
  ctx->state[2] += c;
  ctx->state[3] += d;
  ctx->state[4] += e;
  ctx->state[5] += f;
  ctx->state[6] += g;
  ctx->state[7] += h;
  ns_crypto_secure_zero(w, sizeof(w));
}

static void sha512_update(sha512_ctx_t *ctx, const uint8_t *data, size_t len) {
  if (len == 0u) {
    return;
  }
  ctx->total_bytes += (uint64_t)len;
  size_t offset = 0u;

  if (ctx->buf_len > 0u) {
    size_t take = 128u - ctx->buf_len;
    if (take > len) {
      take = len;
    }
    memcpy(ctx->buf + ctx->buf_len, data, take);
    ctx->buf_len += take;
    offset += take;
    if (ctx->buf_len == 128u) {
      sha512_compress(ctx, ctx->buf);
      ctx->buf_len = 0u;
    }
  }

  while (offset + 128u <= len) {
    sha512_compress(ctx, data + offset);
    offset += 128u;
  }

  if (offset < len) {
    size_t rem = len - offset;
    memcpy(ctx->buf, data + offset, rem);
    ctx->buf_len = rem;
  }
}

static void sha512_final(sha512_ctx_t *ctx, uint8_t *out) {
  uint64_t hi_bits = ctx->total_bytes >> 61u;
  uint64_t lo_bits = ctx->total_bytes << 3u;
  ctx->buf[ctx->buf_len++] = 0x80u;
  if (ctx->buf_len > 112u) {
    memset(ctx->buf + ctx->buf_len, 0, 128u - ctx->buf_len);
    sha512_compress(ctx, ctx->buf);
    ctx->buf_len = 0u;
  }
  memset(ctx->buf + ctx->buf_len, 0, 112u - ctx->buf_len);
  store_be64(ctx->buf + 112u, hi_bits);
  store_be64(ctx->buf + 120u, lo_bits);
  sha512_compress(ctx, ctx->buf);

  size_t words = ctx->is_384 ? 6u : 8u;
  for (size_t i = 0u; i < words; ++i) {
    store_be64(out + i * 8u, ctx->state[i]);
  }
  ns_crypto_secure_zero(ctx, sizeof(*ctx));
}

/* Unified streaming hash wrapper for internal HMAC/KDF use */
typedef struct hash_ctx {
  ns_crypto_hash_alg_t alg;
  union {
    sha256_ctx_t s256;
    sha512_ctx_t s512;
  } u;
} hash_ctx_t;

static ns_crypto_status_t hash_init(hash_ctx_t *ctx, ns_crypto_hash_alg_t alg) {
  ctx->alg = alg;
  switch (alg) {
    case NS_CRYPTO_HASH_SHA256:
      sha256_init(&ctx->u.s256);
      return NS_CRYPTO_OK;
    case NS_CRYPTO_HASH_SHA384:
      sha512_init(&ctx->u.s512, 1);
      return NS_CRYPTO_OK;
    case NS_CRYPTO_HASH_SHA512:
      sha512_init(&ctx->u.s512, 0);
      return NS_CRYPTO_OK;
    default:
      return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
}

static void hash_update(hash_ctx_t *ctx, const uint8_t *data, size_t len) {
  if (ctx->alg == NS_CRYPTO_HASH_SHA256) {
    sha256_update(&ctx->u.s256, data, len);
  } else {
    sha512_update(&ctx->u.s512, data, len);
  }
}

static void hash_final(hash_ctx_t *ctx, uint8_t *out) {
  if (ctx->alg == NS_CRYPTO_HASH_SHA256) {
    sha256_final(&ctx->u.s256, out);
  } else {
    sha512_final(&ctx->u.s512, out);
  }
}

ns_crypto_status_t ns_crypto_digest(
    ns_crypto_hash_alg_t alg,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
  if (out == NULL || (data_len > 0u && data == NULL)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_cap < dsize) {
    return NS_CRYPTO_ERR_BUFFER_TOO_SMALL;
  }
  hash_ctx_t ctx;
  hash_init(&ctx, alg);
  if (data_len > 0u) {
    hash_update(&ctx, data, data_len);
  }
  hash_final(&ctx, out);
  if (out_len != NULL) {
    *out_len = dsize;
  }
  return NS_CRYPTO_OK;
}

/* -------------------------------------------------------------------------- */
/* HMAC (RFC 2104)                                                            */
/* -------------------------------------------------------------------------- */

static ns_crypto_status_t hmac_compute_parts(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *part1,
    size_t part1_len,
    const uint8_t *part2,
    size_t part2_len,
    const uint8_t *part3,
    size_t part3_len,
    uint8_t *out) {
  size_t bsize = hash_block_size(alg);
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (bsize == 0u || dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }

  uint8_t k_block[128];
  memset(k_block, 0, sizeof(k_block));

  if (key_len > bsize) {
    size_t hashed_len = 0u;
    ns_crypto_status_t st = ns_crypto_digest(alg, key, key_len, k_block, sizeof(k_block), &hashed_len);
    if (st != NS_CRYPTO_OK) {
      ns_crypto_secure_zero(k_block, sizeof(k_block));
      return st;
    }
  } else if (key_len > 0u) {
    memcpy(k_block, key, key_len);
  }

  uint8_t ipad[128];
  uint8_t opad[128];
  for (size_t i = 0u; i < bsize; ++i) {
    ipad[i] = (uint8_t)(k_block[i] ^ 0x36u);
    opad[i] = (uint8_t)(k_block[i] ^ 0x5cu);
  }

  uint8_t inner_digest[NS_CRYPTO_MAX_DIGEST_SIZE];
  hash_ctx_t ctx;
  hash_init(&ctx, alg);
  hash_update(&ctx, ipad, bsize);
  if (part1_len > 0u) {
    hash_update(&ctx, part1, part1_len);
  }
  if (part2_len > 0u) {
    hash_update(&ctx, part2, part2_len);
  }
  if (part3_len > 0u) {
    hash_update(&ctx, part3, part3_len);
  }
  hash_final(&ctx, inner_digest);

  hash_init(&ctx, alg);
  hash_update(&ctx, opad, bsize);
  hash_update(&ctx, inner_digest, dsize);
  hash_final(&ctx, out);

  ns_crypto_secure_zero(k_block, sizeof(k_block));
  ns_crypto_secure_zero(ipad, sizeof(ipad));
  ns_crypto_secure_zero(opad, sizeof(opad));
  ns_crypto_secure_zero(inner_digest, sizeof(inner_digest));
  return NS_CRYPTO_OK;
}

ns_crypto_status_t ns_crypto_hmac(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    uint8_t *out,
    size_t out_cap,
    size_t *out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
  if (out == NULL || (key_len > 0u && key == NULL) || (data_len > 0u && data == NULL)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_cap < dsize) {
    return NS_CRYPTO_ERR_BUFFER_TOO_SMALL;
  }
  ns_crypto_status_t st = hmac_compute_parts(alg, key, key_len, data, data_len, NULL, 0u, NULL, 0u, out);
  if (st == NS_CRYPTO_OK && out_len != NULL) {
    *out_len = dsize;
  }
  return st;
}

ns_crypto_status_t ns_crypto_hmac_verify(
    ns_crypto_hash_alg_t alg,
    const uint8_t *key,
    size_t key_len,
    const uint8_t *data,
    size_t data_len,
    const uint8_t *signature,
    size_t signature_len,
    int *out_valid) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
  if (out_valid == NULL || signature == NULL ||
      (key_len > 0u && key == NULL) || (data_len > 0u && data == NULL)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (signature_len != dsize) {
    *out_valid = 0;
    return NS_CRYPTO_OK;
  }
  uint8_t expected[NS_CRYPTO_MAX_DIGEST_SIZE];
  ns_crypto_status_t st = hmac_compute_parts(alg, key, key_len, data, data_len, NULL, 0u, NULL, 0u, expected);
  if (st != NS_CRYPTO_OK) {
    ns_crypto_secure_zero(expected, sizeof(expected));
    return st;
  }
  *out_valid = ns_crypto_constant_time_eq(expected, signature, dsize);
  ns_crypto_secure_zero(expected, sizeof(expected));
  return NS_CRYPTO_OK;
}

/* -------------------------------------------------------------------------- */
/* PBKDF2-HMAC (RFC 8018)                                                     */
/* -------------------------------------------------------------------------- */

ns_crypto_status_t ns_crypto_pbkdf2(
    ns_crypto_hash_alg_t alg,
    const uint8_t *password,
    size_t password_len,
    const uint8_t *salt,
    size_t salt_len,
    uint32_t iterations,
    uint8_t *out,
    size_t out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
  if (iterations == 0u ||
      (password_len > 0u && password == NULL) ||
      (salt_len > 0u && salt == NULL) ||
      (out_len > 0u && out == NULL)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_len == 0u) {
    return NS_CRYPTO_OK;
  }

  uint8_t u_prev[NS_CRYPTO_MAX_DIGEST_SIZE];
  uint8_t u_curr[NS_CRYPTO_MAX_DIGEST_SIZE];
  uint8_t t_block[NS_CRYPTO_MAX_DIGEST_SIZE];

  size_t generated = 0u;
  uint32_t block_idx = 1u;

  while (generated < out_len) {
    uint8_t counter_be[4];
    store_be32(counter_be, block_idx);

    ns_crypto_status_t st = hmac_compute_parts(
        alg, password, password_len,
        salt, salt_len,
        counter_be, sizeof(counter_be),
        NULL, 0u,
        u_prev);
    if (st != NS_CRYPTO_OK) {
      ns_crypto_secure_zero(u_prev, sizeof(u_prev));
      ns_crypto_secure_zero(u_curr, sizeof(u_curr));
      ns_crypto_secure_zero(t_block, sizeof(t_block));
      return st;
    }

    memcpy(t_block, u_prev, dsize);

    for (uint32_t c = 2u; c <= iterations; ++c) {
      st = hmac_compute_parts(alg, password, password_len, u_prev, dsize, NULL, 0u, NULL, 0u, u_curr);
      if (st != NS_CRYPTO_OK) {
        ns_crypto_secure_zero(u_prev, sizeof(u_prev));
        ns_crypto_secure_zero(u_curr, sizeof(u_curr));
        ns_crypto_secure_zero(t_block, sizeof(t_block));
        return st;
      }
      for (size_t j = 0u; j < dsize; ++j) {
        t_block[j] ^= u_curr[j];
      }
      memcpy(u_prev, u_curr, dsize);
    }

    size_t copy_len = out_len - generated;
    if (copy_len > dsize) {
      copy_len = dsize;
    }
    memcpy(out + generated, t_block, copy_len);
    generated += copy_len;
    block_idx++;
  }

  ns_crypto_secure_zero(u_prev, sizeof(u_prev));
  ns_crypto_secure_zero(u_curr, sizeof(u_curr));
  ns_crypto_secure_zero(t_block, sizeof(t_block));
  return NS_CRYPTO_OK;
}

/* -------------------------------------------------------------------------- */
/* HKDF (RFC 5869)                                                            */
/* -------------------------------------------------------------------------- */

ns_crypto_status_t ns_crypto_hkdf(
    ns_crypto_hash_alg_t alg,
    const uint8_t *ikm,
    size_t ikm_len,
    const uint8_t *salt,
    size_t salt_len,
    const uint8_t *info,
    size_t info_len,
    uint8_t *out,
    size_t out_len) {
  size_t dsize = ns_crypto_hash_digest_size(alg);
  if (dsize == 0u) {
    return NS_CRYPTO_ERR_UNSUPPORTED_ALG;
  }
  if ((ikm_len > 0u && ikm == NULL) ||
      (salt_len > 0u && salt == NULL) ||
      (info_len > 0u && info == NULL) ||
      (out_len > 0u && out == NULL)) {
    return NS_CRYPTO_ERR_INVALID_ARG;
  }
  if (out_len > 255u * dsize) {
    return NS_CRYPTO_ERR_OUTPUT_TOO_LARGE;
  }
  if (out_len == 0u) {
    return NS_CRYPTO_OK;
  }

  uint8_t zero_salt[NS_CRYPTO_MAX_DIGEST_SIZE];
  memset(zero_salt, 0, sizeof(zero_salt));
  const uint8_t *actual_salt = (salt != NULL && salt_len > 0u) ? salt : zero_salt;
  size_t actual_salt_len = (salt != NULL && salt_len > 0u) ? salt_len : dsize;

  uint8_t prk[NS_CRYPTO_MAX_DIGEST_SIZE];
  ns_crypto_status_t st = hmac_compute_parts(
      alg, actual_salt, actual_salt_len, ikm, ikm_len, NULL, 0u, NULL, 0u, prk);
  if (st != NS_CRYPTO_OK) {
    ns_crypto_secure_zero(prk, sizeof(prk));
    return st;
  }

  uint8_t t_prev[NS_CRYPTO_MAX_DIGEST_SIZE];
  size_t t_prev_len = 0u;
  size_t generated = 0u;
  uint8_t counter = 1u;

  while (generated < out_len) {
    uint8_t t_curr[NS_CRYPTO_MAX_DIGEST_SIZE];
    st = hmac_compute_parts(
        alg, prk, dsize,
        t_prev, t_prev_len,
        info, info_len,
        &counter, 1u,
        t_curr);
    if (st != NS_CRYPTO_OK) {
      ns_crypto_secure_zero(prk, sizeof(prk));
      ns_crypto_secure_zero(t_prev, sizeof(t_prev));
      ns_crypto_secure_zero(t_curr, sizeof(t_curr));
      return st;
    }

    size_t copy_len = out_len - generated;
    if (copy_len > dsize) {
      copy_len = dsize;
    }
    memcpy(out + generated, t_curr, copy_len);
    memcpy(t_prev, t_curr, dsize);
    t_prev_len = dsize;
    generated += copy_len;
    counter++;
    ns_crypto_secure_zero(t_curr, sizeof(t_curr));
  }

  ns_crypto_secure_zero(prk, sizeof(prk));
  ns_crypto_secure_zero(t_prev, sizeof(t_prev));
  return NS_CRYPTO_OK;
}
