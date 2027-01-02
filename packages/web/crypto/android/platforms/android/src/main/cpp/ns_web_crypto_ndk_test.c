#include "ns_web_crypto_ndk.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int hex_nibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

static size_t hex_to_bytes(const char *hex, uint8_t *out, size_t cap) {
  size_t len = strlen(hex);
  if (len % 2u != 0u || len / 2u > cap) {
    fprintf(stderr, "hex_to_bytes invalid length\n");
    exit(1);
  }
  for (size_t i = 0u; i < len / 2u; ++i) {
    int hi = hex_nibble(hex[i * 2u]);
    int lo = hex_nibble(hex[i * 2u + 1u]);
    if (hi < 0 || lo < 0) {
      fprintf(stderr, "hex_to_bytes invalid char\n");
      exit(1);
    }
    out[i] = (uint8_t)((hi << 4) | lo);
  }
  return len / 2u;
}

static void assert_hex_eq(const char *label, const uint8_t *actual, size_t len, const char *expected_hex) {
  uint8_t expected[256];
  size_t exp_len = hex_to_bytes(expected_hex, expected, sizeof(expected));
  if (exp_len != len || memcmp(actual, expected, len) != 0) {
    fprintf(stderr, "FAIL [%s]\n  expected: %s\n  actual:   ", label, expected_hex);
    for (size_t i = 0u; i < len; ++i) {
      fprintf(stderr, "%02x", actual[i]);
    }
    fprintf(stderr, "\n");
    exit(1);
  }
  printf("PASS %s\n", label);
}

static void test_csprng(void) {
  uint8_t a[32];
  uint8_t b[32];
  memset(a, 0, sizeof(a));
  memset(b, 0, sizeof(b));
  if (ns_crypto_random_bytes(a, sizeof(a)) != NS_CRYPTO_OK ||
      ns_crypto_random_bytes(b, sizeof(b)) != NS_CRYPTO_OK) {
    fprintf(stderr, "FAIL csprng call\n");
    exit(1);
  }
  int any_nonzero = 0;
  for (size_t i = 0u; i < sizeof(a); ++i) {
    if (a[i] != 0u) any_nonzero = 1;
  }
  if (!any_nonzero || memcmp(a, b, sizeof(a)) == 0) {
    fprintf(stderr, "FAIL csprng entropy check\n");
    exit(1);
  }
  printf("PASS CSPRNG getrandom(2) 32-byte entropy check\n");
}

static void test_sha_vectors(void) {
  uint8_t out[64];
  size_t out_len = 0u;

  ns_crypto_digest(NS_CRYPTO_HASH_SHA256, (const uint8_t *)"", 0u, out, sizeof(out), &out_len);
  assert_hex_eq("SHA-256 empty", out, out_len,
                "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");

  ns_crypto_digest(NS_CRYPTO_HASH_SHA256, (const uint8_t *)"abc", 3u, out, sizeof(out), &out_len);
  assert_hex_eq("SHA-256 'abc' (FIPS 180-4)", out, out_len,
                "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

  const char *msg2 = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
  ns_crypto_digest(NS_CRYPTO_HASH_SHA256, (const uint8_t *)msg2, strlen(msg2), out, sizeof(out), &out_len);
  assert_hex_eq("SHA-256 448-bit multi-block (FIPS 180-4)", out, out_len,
                "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");

  ns_crypto_digest(NS_CRYPTO_HASH_SHA384, (const uint8_t *)"abc", 3u, out, sizeof(out), &out_len);
  assert_hex_eq("SHA-384 'abc' (FIPS 180-4)", out, out_len,
                "cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed"
                "8086072ba1e7cc2358baeca134c825a7");

  ns_crypto_digest(NS_CRYPTO_HASH_SHA512, (const uint8_t *)"abc", 3u, out, sizeof(out), &out_len);
  assert_hex_eq("SHA-512 'abc' (FIPS 180-4)", out, out_len,
                "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a"
                "2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f");

  const char *msg512 =
      "abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmno"
      "ijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu";
  ns_crypto_digest(NS_CRYPTO_HASH_SHA512, (const uint8_t *)msg512, strlen(msg512), out, sizeof(out), &out_len);
  assert_hex_eq("SHA-512 896-bit multi-block (FIPS 180-4)", out, out_len,
                "8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018"
                "501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909");
}

static void test_hmac_vectors(void) {
  uint8_t out[64];
  size_t out_len = 0u;

  const char *key2 = "Jefe";
  const char *data2 = "what do ya want for nothing?";
  ns_crypto_hmac(NS_CRYPTO_HASH_SHA256,
                 (const uint8_t *)key2, strlen(key2),
                 (const uint8_t *)data2, strlen(data2),
                 out, sizeof(out), &out_len);
  assert_hex_eq("HMAC-SHA256 RFC 4231 TC2", out, out_len,
                "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");

  int valid = 0;
  ns_crypto_hmac_verify(NS_CRYPTO_HASH_SHA256,
                        (const uint8_t *)key2, strlen(key2),
                        (const uint8_t *)data2, strlen(data2),
                        out, out_len, &valid);
  if (valid != 1) {
    fprintf(stderr, "FAIL HMAC-SHA256 verify valid\n");
    exit(1);
  }
  out[0] ^= 0x01u;
  ns_crypto_hmac_verify(NS_CRYPTO_HASH_SHA256,
                        (const uint8_t *)key2, strlen(key2),
                        (const uint8_t *)data2, strlen(data2),
                        out, out_len, &valid);
  if (valid != 0) {
    fprintf(stderr, "FAIL HMAC-SHA256 verify tampered\n");
    exit(1);
  }
  printf("PASS HMAC-SHA256 constant-time verify & tamper rejection\n");

  uint8_t long_key[131];
  memset(long_key, 0xaa, sizeof(long_key));
  const char *data6 = "Test Using Larger Than Block-Size Key - Hash Key First";
  ns_crypto_hmac(NS_CRYPTO_HASH_SHA256, long_key, sizeof(long_key),
                 (const uint8_t *)data6, strlen(data6), out, sizeof(out), &out_len);
  assert_hex_eq("HMAC-SHA256 RFC 4231 TC6 (key > block size)", out, out_len,
                "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");

  ns_crypto_hmac(NS_CRYPTO_HASH_SHA512,
                 (const uint8_t *)key2, strlen(key2),
                 (const uint8_t *)data2, strlen(data2),
                 out, sizeof(out), &out_len);
  assert_hex_eq("HMAC-SHA512 RFC 4231 TC2", out, out_len,
                "164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea250554"
                "9758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737");
}

static void test_pbkdf2_and_hkdf_vectors(void) {
  uint8_t dk[64];

  ns_crypto_pbkdf2(NS_CRYPTO_HASH_SHA256,
                   (const uint8_t *)"password", 8u,
                   (const uint8_t *)"salt", 4u, 1u, dk, 32u);
  assert_hex_eq("PBKDF2-HMAC-SHA256 c=1", dk, 32u,
                "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b");

  ns_crypto_pbkdf2(NS_CRYPTO_HASH_SHA256,
                   (const uint8_t *)"password", 8u,
                   (const uint8_t *)"salt", 4u, 2u, dk, 32u);
  assert_hex_eq("PBKDF2-HMAC-SHA256 c=2", dk, 32u,
                "ae4d0c95af6b46d32d0adff928f06dd02a303f8ef3c251dfd6e2d85a95474c43");

  ns_crypto_pbkdf2(NS_CRYPTO_HASH_SHA256,
                   (const uint8_t *)"password", 8u,
                   (const uint8_t *)"salt", 4u, 4096u, dk, 32u);
  assert_hex_eq("PBKDF2-HMAC-SHA256 c=4096", dk, 32u,
                "c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a");

  uint8_t ikm[22];
  memset(ikm, 0x0b, sizeof(ikm));
  uint8_t salt[13];
  uint8_t info[10];
  size_t salt_len = hex_to_bytes("000102030405060708090a0b0c", salt, sizeof(salt));
  size_t info_len = hex_to_bytes("f0f1f2f3f4f5f6f7f8f9", info, sizeof(info));
  uint8_t okm[42];

  ns_crypto_hkdf(NS_CRYPTO_HASH_SHA256, ikm, sizeof(ikm), salt, salt_len, info, info_len, okm, 42u);
  assert_hex_eq("HKDF-SHA256 RFC 5869 TC1", okm, 42u,
                "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf"
                "34007208d5b887185865");

  ns_crypto_hkdf(NS_CRYPTO_HASH_SHA256, ikm, sizeof(ikm), NULL, 0u, NULL, 0u, okm, 42u);
  assert_hex_eq("HKDF-SHA256 RFC 5869 TC3 (empty salt/info)", okm, 42u,
                "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d"
                "9d201395faa4b61a96c8");
}

static void test_aes_gcm_vectors(void) {
  /* NIST SP 800-38D Test Case 4: AES-128-GCM with AAD */
  uint8_t key128[16], iv[12], pt[64], aad[20], ct[64], dec[64], tag[16];
  hex_to_bytes("feffe9928665731c6d6a8f9467308308", key128, sizeof(key128));
  hex_to_bytes("cafebabefacedbaddecaf888", iv, sizeof(iv));
  size_t pt_len = hex_to_bytes(
      "d9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a72"
      "1c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b39",
      pt, sizeof(pt));
  size_t aad_len = hex_to_bytes("feedfacedeadbeeffeedfacedeadbeefabaddad2", aad, sizeof(aad));

  if (ns_crypto_aes_gcm_encrypt(key128, 16u, iv, 12u, aad, aad_len, pt, pt_len, ct, tag, 16u) != NS_CRYPTO_OK) {
    fprintf(stderr, "FAIL AES-128-GCM encrypt\n");
    exit(1);
  }
  assert_hex_eq("AES-128-GCM NIST TC4 ciphertext", ct, pt_len,
                "42831ec2217774244b7221b784d0d49ce3aa212f2c02a4e035c17e2329aca12e"
                "21d514b25466931c7d8f6a5aac84aa051ba30b396a0aac973d58e091");
  assert_hex_eq("AES-128-GCM NIST TC4 tag", tag, 16u, "5bc94fbc3221a5db94fae95ae7121a47");

  if (ns_crypto_aes_gcm_decrypt(key128, 16u, iv, 12u, aad, aad_len, ct, pt_len, tag, 16u, dec) != NS_CRYPTO_OK ||
      memcmp(dec, pt, pt_len) != 0) {
    fprintf(stderr, "FAIL AES-128-GCM decrypt round-trip\n");
    exit(1);
  }
  printf("PASS AES-128-GCM NIST TC4 decrypt round-trip\n");

  /* NIST SP 800-38D Test Case 16: AES-256-GCM with AAD */
  uint8_t key256[32];
  hex_to_bytes("feffe9928665731c6d6a8f9467308308feffe9928665731c6d6a8f9467308308", key256, sizeof(key256));
  if (ns_crypto_aes_gcm_encrypt(key256, 32u, iv, 12u, aad, aad_len, pt, pt_len, ct, tag, 16u) != NS_CRYPTO_OK) {
    fprintf(stderr, "FAIL AES-256-GCM encrypt\n");
    exit(1);
  }
  assert_hex_eq("AES-256-GCM NIST TC16 ciphertext", ct, pt_len,
                "522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa"
                "8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662");
  assert_hex_eq("AES-256-GCM NIST TC16 tag", tag, 16u, "76fc6ece0f4e1768cddf8853bb2d551b");

  memset(dec, 0, sizeof(dec));
  if (ns_crypto_aes_gcm_decrypt(key256, 32u, iv, 12u, aad, aad_len, ct, pt_len, tag, 16u, dec) != NS_CRYPTO_OK ||
      memcmp(dec, pt, pt_len) != 0) {
    fprintf(stderr, "FAIL AES-256-GCM decrypt round-trip\n");
    exit(1);
  }
  printf("PASS AES-256-GCM NIST TC16 decrypt round-trip\n");

  /* Tamper detection: ciphertext bit flip */
  ct[0] ^= 0x80u;
  memset(dec, 0xaa, pt_len);
  if (ns_crypto_aes_gcm_decrypt(key256, 32u, iv, 12u, aad, aad_len, ct, pt_len, tag, 16u, dec) !=
      NS_CRYPTO_ERR_AUTH_FAILED) {
    fprintf(stderr, "FAIL AES-256-GCM tamper ciphertext detection\n");
    exit(1);
  }
  for (size_t i = 0u; i < pt_len; ++i) {
    if (dec[i] != 0u) {
      fprintf(stderr, "FAIL AES-256-GCM failed decrypt must zero plaintext\n");
      exit(1);
    }
  }
  ct[0] ^= 0x80u;

  /* Tamper detection: tag bit flip */
  tag[15] ^= 0x01u;
  if (ns_crypto_aes_gcm_decrypt(key256, 32u, iv, 12u, aad, aad_len, ct, pt_len, tag, 16u, dec) !=
      NS_CRYPTO_ERR_AUTH_FAILED) {
    fprintf(stderr, "FAIL AES-256-GCM tamper tag detection\n");
    exit(1);
  }
  tag[15] ^= 0x01u;

  /* Tamper detection: AAD bit flip */
  aad[0] ^= 0x01u;
  if (ns_crypto_aes_gcm_decrypt(key256, 32u, iv, 12u, aad, aad_len, ct, pt_len, tag, 16u, dec) !=
      NS_CRYPTO_ERR_AUTH_FAILED) {
    fprintf(stderr, "FAIL AES-256-GCM tamper AAD detection\n");
    exit(1);
  }
  printf("PASS AES-256-GCM tamper detection (ciphertext, tag, AAD) & zero-on-fail\n");

  /* Non-12-byte IV round-trip (16-byte IV) */
  uint8_t iv16[16];
  ns_crypto_random_bytes(iv16, sizeof(iv16));
  const char *msg = "Zero-JNI Android NDK AES-256-GCM with 16-byte IV";
  size_t msg_len = strlen(msg);
  uint8_t ct2[64], dec2[64], tag2[16];
  if (ns_crypto_aes_gcm_encrypt(key256, 32u, iv16, sizeof(iv16), NULL, 0u,
                                (const uint8_t *)msg, msg_len, ct2, tag2, 16u) != NS_CRYPTO_OK ||
      ns_crypto_aes_gcm_decrypt(key256, 32u, iv16, sizeof(iv16), NULL, 0u,
                                ct2, msg_len, tag2, 16u, dec2) != NS_CRYPTO_OK ||
      memcmp(dec2, msg, msg_len) != 0) {
    fprintf(stderr, "FAIL AES-256-GCM 16-byte IV round-trip\n");
    exit(1);
  }
  printf("PASS AES-256-GCM 16-byte IV round-trip\n");
}

int main(void) {
  test_csprng();
  test_sha_vectors();
  test_hmac_vectors();
  test_pbkdf2_and_hkdf_vectors();
  test_aes_gcm_vectors();
  printf("ALL NS_WEB_CRYPTO_NDK C11 NIST/RFC TESTS PASSED (100%%)\n");
  return 0;
}
