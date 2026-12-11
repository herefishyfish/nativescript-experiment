#ifndef NS_ATOMIC_H
#define NS_ATOMIC_H

#include <stdint.h>

#if defined(__cplusplus)
#define NS_STATIC_ASSERT(cond, msg) static_assert((cond), msg)
#else
#define NS_STATIC_ASSERT(cond, msg) _Static_assert((cond), msg)
#endif

#if defined(_MSC_VER)
#include <intrin.h>

NS_STATIC_ASSERT(sizeof(long) == sizeof(uint32_t),
                 "MSVC atomic helpers require 32-bit long");

static inline uint32_t ns_atomic_load_relaxed_u32(
    const volatile uint32_t *ptr) {
#if defined(_M_ARM64) || defined(_M_ARM)
  return (uint32_t)__iso_volatile_load32((const volatile int *)ptr);
#else
  return *ptr;
#endif
}

static inline uint32_t ns_atomic_load_acquire_u32(
    const volatile uint32_t *ptr) {
#if defined(_M_ARM64)
  uint32_t value = (uint32_t)__iso_volatile_load32((const volatile int *)ptr);
  __dmb(_ARM64_BARRIER_ISH);
  return value;
#elif defined(_M_ARM)
  uint32_t value = (uint32_t)__iso_volatile_load32((const volatile int *)ptr);
  __dmb(_ARM_BARRIER_ISH);
  return value;
#else
  uint32_t value = *ptr;
  _ReadWriteBarrier();
  return value;
#endif
}

static inline void ns_atomic_store_relaxed_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
#if defined(_M_ARM64) || defined(_M_ARM)
  __iso_volatile_store32((volatile int *)ptr, (int)value);
#else
  *ptr = value;
#endif
}

static inline void ns_atomic_store_release_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
#if defined(_M_ARM64)
  __dmb(_ARM64_BARRIER_ISH);
  __iso_volatile_store32((volatile int *)ptr, (int)value);
#elif defined(_M_ARM)
  __dmb(_ARM_BARRIER_ISH);
  __iso_volatile_store32((volatile int *)ptr, (int)value);
#elif defined(_M_IX86) || defined(_M_X64)
  _ReadWriteBarrier();
  *ptr = value;
#else
  (void)_InterlockedExchange((volatile long *)ptr, (long)value);
#endif
}

static inline uint32_t ns_atomic_fetch_add_u32(volatile uint32_t *ptr,
                                               uint32_t delta) {
  return (uint32_t)_InterlockedExchangeAdd((volatile long *)ptr, (long)delta);
}

static inline uint32_t ns_atomic_fetch_or_u32(volatile uint32_t *ptr,
                                              uint32_t mask) {
  return (uint32_t)_InterlockedOr((volatile long *)ptr, (long)mask);
}

static inline int ns_atomic_compare_exchange_u32(volatile uint32_t *ptr,
                                                 uint32_t *expected,
                                                 uint32_t desired) {
  uint32_t exp = *expected;
  uint32_t prev = (uint32_t)_InterlockedCompareExchange(
      (volatile long *)ptr, (long)desired, (long)exp);
  if (prev == exp) {
    return 1;
  }
  *expected = prev;
  return 0;
}

static inline void ns_atomic_thread_fence_acq_rel(void) {
#if defined(_M_ARM64)
  __dmb(_ARM64_BARRIER_ISH);
#elif defined(_M_ARM)
  __dmb(_ARM_BARRIER_ISH);
#else
  _ReadWriteBarrier();
#endif
}

#elif defined(__clang__) || defined(__GNUC__)

static inline uint32_t ns_atomic_load_relaxed_u32(
    const volatile uint32_t *ptr) {
  return __atomic_load_n(ptr, __ATOMIC_RELAXED);
}

static inline uint32_t ns_atomic_load_acquire_u32(
    const volatile uint32_t *ptr) {
  return __atomic_load_n(ptr, __ATOMIC_ACQUIRE);
}

static inline void ns_atomic_store_relaxed_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
  __atomic_store_n(ptr, value, __ATOMIC_RELAXED);
}

static inline void ns_atomic_store_release_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
  __atomic_store_n(ptr, value, __ATOMIC_RELEASE);
}

static inline uint32_t ns_atomic_fetch_add_u32(volatile uint32_t *ptr,
                                               uint32_t delta) {
  return __atomic_fetch_add(ptr, delta, __ATOMIC_ACQ_REL);
}

static inline uint32_t ns_atomic_fetch_or_u32(volatile uint32_t *ptr,
                                              uint32_t mask) {
  return __atomic_fetch_or(ptr, mask, __ATOMIC_ACQ_REL);
}

static inline int ns_atomic_compare_exchange_u32(volatile uint32_t *ptr,
                                                 uint32_t *expected,
                                                 uint32_t desired) {
  return __atomic_compare_exchange_n(ptr, expected, desired, 0,
                                     __ATOMIC_ACQ_REL, __ATOMIC_ACQUIRE)
             ? 1
             : 0;
}

static inline void ns_atomic_thread_fence_acq_rel(void) {
  __atomic_thread_fence(__ATOMIC_ACQ_REL);
}

#elif !defined(__STDC_NO_ATOMICS__)
#include <stdatomic.h>

static inline uint32_t ns_atomic_load_relaxed_u32(
    const volatile uint32_t *ptr) {
  return atomic_load_explicit((const volatile _Atomic(uint32_t) *)ptr,
                              memory_order_relaxed);
}

static inline uint32_t ns_atomic_load_acquire_u32(
    const volatile uint32_t *ptr) {
  return atomic_load_explicit((const volatile _Atomic(uint32_t) *)ptr,
                              memory_order_acquire);
}

static inline void ns_atomic_store_relaxed_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
  atomic_store_explicit((volatile _Atomic(uint32_t) *)ptr, value,
                        memory_order_relaxed);
}

static inline void ns_atomic_store_release_u32(volatile uint32_t *ptr,
                                               uint32_t value) {
  atomic_store_explicit((volatile _Atomic(uint32_t) *)ptr, value,
                        memory_order_release);
}

static inline uint32_t ns_atomic_fetch_add_u32(volatile uint32_t *ptr,
                                               uint32_t delta) {
  return atomic_fetch_add_explicit((volatile _Atomic(uint32_t) *)ptr, delta,
                                   memory_order_acq_rel);
}

static inline uint32_t ns_atomic_fetch_or_u32(volatile uint32_t *ptr,
                                              uint32_t mask) {
  return atomic_fetch_or_explicit((volatile _Atomic(uint32_t) *)ptr, mask,
                                  memory_order_acq_rel);
}

static inline int ns_atomic_compare_exchange_u32(volatile uint32_t *ptr,
                                                 uint32_t *expected,
                                                 uint32_t desired) {
  return atomic_compare_exchange_strong_explicit(
             (volatile _Atomic(uint32_t) *)ptr, expected, desired,
             memory_order_acq_rel, memory_order_acquire)
             ? 1
             : 0;
}

static inline void ns_atomic_thread_fence_acq_rel(void) {
  atomic_thread_fence(memory_order_acq_rel);
}

#else
#error "No supported atomic implementation available for this compiler."
#endif

#endif /* NS_ATOMIC_H */
