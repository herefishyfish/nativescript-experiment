#ifndef NS_TEST_H
#define NS_TEST_H

#include <stdint.h>
#include <stdio.h>
#include <string.h>

typedef struct ns_test_state {
  uint32_t passed;
  uint32_t failed;
  int current_failed;
} ns_test_state_t;

static ns_test_state_t ns_test_global = {0u, 0u, 0};

#define NS_ASSERT_TRUE(cond)                                                     \
  do {                                                                           \
    if (!(cond)) {                                                               \
      fprintf(stderr, "  [ASSERT] %s:%d: expected true: %s\n", __FILE__,         \
              __LINE__, #cond);                                                  \
      ns_test_global.current_failed = 1;                                         \
      return;                                                                    \
    }                                                                            \
  } while (0)

#define NS_ASSERT_EQ_U32(expected, actual)                                       \
  do {                                                                           \
    uint32_t ns_exp_ = (uint32_t)(expected);                                     \
    uint32_t ns_act_ = (uint32_t)(actual);                                       \
    if (ns_exp_ != ns_act_) {                                                    \
      fprintf(stderr, "  [ASSERT] %s:%d: expected %u (0x%X), got %u (0x%X)\n",   \
              __FILE__, __LINE__, ns_exp_, ns_exp_, ns_act_, ns_act_);           \
      ns_test_global.current_failed = 1;                                         \
      return;                                                                    \
    }                                                                            \
  } while (0)

#define NS_ASSERT_EQ_INT(expected, actual)                                       \
  do {                                                                           \
    int ns_exp_ = (int)(expected);                                               \
    int ns_act_ = (int)(actual);                                                 \
    if (ns_exp_ != ns_act_) {                                                    \
      fprintf(stderr, "  [ASSERT] %s:%d: expected %d, got %d\n", __FILE__,       \
              __LINE__, ns_exp_, ns_act_);                                       \
      ns_test_global.current_failed = 1;                                         \
      return;                                                                    \
    }                                                                            \
  } while (0)

#define NS_ASSERT_EQ_F32(expected, actual, eps)                                  \
  do {                                                                           \
    float ns_exp_ = (float)(expected);                                           \
    float ns_act_ = (float)(actual);                                             \
    float ns_diff_ = ns_exp_ - ns_act_;                                          \
    if (ns_diff_ < 0.0f) {                                                       \
      ns_diff_ = -ns_diff_;                                                      \
    }                                                                            \
    if (!(ns_diff_ <= (float)(eps))) {                                           \
      fprintf(stderr, "  [ASSERT] %s:%d: expected %.6f, got %.6f (eps %.6f)\n",  \
              __FILE__, __LINE__, (double)ns_exp_, (double)ns_act_,              \
              (double)(eps));                                                    \
      ns_test_global.current_failed = 1;                                         \
      return;                                                                    \
    }                                                                            \
  } while (0)

#define NS_ASSERT_EQ_BYTES(expected, actual, len)                                \
  do {                                                                           \
    size_t ns_len_ = (size_t)(len);                                              \
    if (ns_len_ > 0u && memcmp((expected), (actual), ns_len_) != 0) {            \
      fprintf(stderr, "  [ASSERT] %s:%d: byte mismatch (len=%u)\n", __FILE__,    \
              __LINE__, (unsigned)ns_len_);                                      \
      ns_test_global.current_failed = 1;                                         \
      return;                                                                    \
    }                                                                            \
  } while (0)

#define NS_RUN_TEST(fn)                                                          \
  do {                                                                           \
    ns_test_global.current_failed = 0;                                           \
    fn();                                                                        \
    if (ns_test_global.current_failed) {                                         \
      ns_test_global.failed++;                                                   \
      printf("[FAIL] %s\n", #fn);                                                \
    } else {                                                                     \
      ns_test_global.passed++;                                                   \
      printf("[PASS] %s\n", #fn);                                                \
    }                                                                            \
  } while (0)

#define NS_TEST_SUMMARY()                                                        \
  do {                                                                           \
    printf("NS_TEST_SUMMARY passed=%u failed=%u\n", ns_test_global.passed,       \
           ns_test_global.failed);                                               \
    return ns_test_global.failed == 0u ? 0 : 1;                                  \
  } while (0)

#endif /* NS_TEST_H */
