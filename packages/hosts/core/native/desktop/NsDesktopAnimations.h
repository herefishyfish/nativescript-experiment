#pragma once

#include "NsDesktopTypes.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <limits>
#include <memory>
#include <string>
#include <unordered_map>
#include <vector>

namespace ns::desktop {

namespace anim {

static constexpr uint32_t kMagic = 0x4E534131u; // "NSA1"
static constexpr uint32_t kVersion = 1u;
static constexpr size_t kHeaderBytes = 64u;
static constexpr size_t kTrackHeaderBytes = 8u;
static constexpr size_t kStopBytes = 16u;

// ns_anim_kind_t
static constexpr uint32_t kKindTiming = 1u;
static constexpr uint32_t kKindSpring = 2u;
static constexpr uint32_t kKindKeyframes = 3u;
static constexpr uint32_t kKindSharedElement = 4u;

// ns_anim_control_t (OP_HOST_ANIM_CONTROL = 0x69)
static constexpr uint16_t kCtrlCancel = 1u;
static constexpr uint16_t kCtrlPause = 2u;
static constexpr uint16_t kCtrlResume = 3u;
static constexpr uint16_t kCtrlFinish = 4u;
static constexpr uint16_t kCtrlSeek = 5u;
static constexpr uint16_t kCtrlCancelNode = 6u;
static constexpr uint16_t kCtrlSetPlaybackRate = 7u;

// ns_anim_track_prop_t
static constexpr uint32_t kPropTranslateX = 1u;
static constexpr uint32_t kPropTranslateY = 2u;
static constexpr uint32_t kPropScaleX = 3u;
static constexpr uint32_t kPropScaleY = 4u;
static constexpr uint32_t kPropRotate = 5u;
static constexpr uint32_t kPropRotateX = 6u;
static constexpr uint32_t kPropRotateY = 7u;
static constexpr uint32_t kPropOpacity = 8u;
static constexpr uint32_t kPropBackgroundColor = 9u;
static constexpr uint32_t kPropWidth = 10u;
static constexpr uint32_t kPropHeight = 11u;
static constexpr uint32_t kPropBorderRadius = 12u;
static constexpr uint32_t kPropElevation = 13u;

// ns_anim_curve_kind_t
static constexpr uint32_t kCurveLinear = 0u;
static constexpr uint32_t kCurveEase = 1u;
static constexpr uint32_t kCurveEaseIn = 2u;
static constexpr uint32_t kCurveEaseOut = 3u;
static constexpr uint32_t kCurveEaseInOut = 4u;
static constexpr uint32_t kCurveCubicBezier = 5u;
static constexpr uint32_t kCurveSpring = 6u;
static constexpr uint32_t kCurveSteps = 7u;

// ns_anim_flag_t
static constexpr uint32_t kFlagFillForwards = 0x01u;
static constexpr uint32_t kFlagFillBackwards = 0x02u;
static constexpr uint32_t kFlagDirectionReverse = 0x04u;
static constexpr uint32_t kFlagDirectionAlternate = 0x08u;
static constexpr uint32_t kFlagCommitOnCancel = 0x10u;
static constexpr uint32_t kFlagInterruptExisting = 0x20u;

static constexpr uint32_t kStopFlagFromCurrent = 0x01u;
static constexpr uint32_t kSegCurveInherit = 0xFFFFFFFFu;
static constexpr uint32_t kIterationsInfiniteBits = 0x7F800000u;

static constexpr float kDefaultSpringRest = 0.001f;
static constexpr float kSpringFixedDtSec = 1.0f / 240.0f;
static constexpr float kMaxFrameDtSec = 0.064f;
static constexpr float kDefaultSeekSpringSpanSec = 2.0f;

inline uint32_t readU32LE(const uint8_t* p) {
  return static_cast<uint32_t>(p[0]) |
         (static_cast<uint32_t>(p[1]) << 8) |
         (static_cast<uint32_t>(p[2]) << 16) |
         (static_cast<uint32_t>(p[3]) << 24);
}

inline float bitsToF32(uint32_t bits) {
  float f = 0.0f;
  std::memcpy(&f, &bits, sizeof(float));
  return f;
}

inline float finiteOr(float v, float fallback) {
  return std::isfinite(v) ? v : fallback;
}

inline float nonNegFiniteOrZero(float v) {
  return (std::isfinite(v) && v >= 0.0f) ? v : 0.0f;
}

inline uint32_t lerpRgba(uint32_t fromRgba, uint32_t toRgba, float t) {
  const int fr = static_cast<int>((fromRgba >> 24) & 0xFFu);
  const int fg = static_cast<int>((fromRgba >> 16) & 0xFFu);
  const int fb = static_cast<int>((fromRgba >> 8) & 0xFFu);
  const int fa = static_cast<int>(fromRgba & 0xFFu);

  const int tr = static_cast<int>((toRgba >> 24) & 0xFFu);
  const int tg = static_cast<int>((toRgba >> 16) & 0xFFu);
  const int tb = static_cast<int>((toRgba >> 8) & 0xFFu);
  const int ta = static_cast<int>(toRgba & 0xFFu);

  auto mix = [t](int a, int b) -> uint32_t {
    int v = static_cast<int>(std::lround(static_cast<float>(a) + static_cast<float>(b - a) * t));
    return static_cast<uint32_t>(std::clamp(v, 0, 255));
  };
  return (mix(fr, tr) << 24) | (mix(fg, tg) << 16) | (mix(fb, tb) << 8) | mix(fa, ta);
}

inline float cubicBezier(float x1Raw, float y1Raw, float x2Raw, float y2Raw, float t) {
  if (t <= 0.0f) return 0.0f;
  if (t >= 1.0f) return 1.0f;
  const double x1 = std::clamp(static_cast<double>(x1Raw), 0.0, 1.0);
  const double y1 = static_cast<double>(y1Raw);
  const double x2 = std::clamp(static_cast<double>(x2Raw), 0.0, 1.0);
  const double y2 = static_cast<double>(y2Raw);
  if (x1 == y1 && x2 == y2) return t;

  const double cx = 3.0 * x1;
  const double bx = 3.0 * (x2 - x1) - cx;
  const double ax = 1.0 - cx - bx;

  const double cy = 3.0 * y1;
  const double by = 3.0 * (y2 - y1) - cy;
  const double ay = 1.0 - cy - by;

  const double target = static_cast<double>(t);
  double u = target;
  for (int i = 0; i < 8; ++i) {
    const double x = ((ax * u + bx) * u + cx) * u;
    const double err = x - target;
    if (std::fabs(err) < 1e-6) {
      return static_cast<float>(((ay * u + by) * u + cy) * u);
    }
    const double dx = (3.0 * ax * u + 2.0 * bx) * u + cx;
    if (std::fabs(dx) < 1e-6) break;
    u -= err / dx;
    if (u < 0.0 || u > 1.0) break;
  }

  double lo = 0.0;
  double hi = 1.0;
  u = target;
  for (int i = 0; i < 16; ++i) {
    const double x = ((ax * u + bx) * u + cx) * u;
    if (std::fabs(x - target) < 1e-6 || (hi - lo) < 1e-6) break;
    if (x < target) lo = u;
    else hi = u;
    u = (lo + hi) * 0.5;
  }
  return static_cast<float>(((ay * u + by) * u + cy) * u);
}

inline float stepsEase(float countRaw, bool jumpEnd, float t) {
  if (t <= 0.0f) return 0.0f;
  if (t >= 1.0f) return 1.0f;
  const int count = std::max(1, static_cast<int>(std::lround(countRaw)));
  const float scaled = t * static_cast<float>(count);
  const float step = jumpEnd ? std::floor(scaled) : std::ceil(scaled);
  return std::clamp(step / static_cast<float>(count), 0.0f, 1.0f);
}

inline float evaluateCurve(uint32_t curveKind, float p0, float p1, float p2, float p3, float t) {
  switch (curveKind) {
    case kCurveLinear: return t;
    case kCurveEase: return cubicBezier(0.25f, 0.1f, 0.25f, 1.0f, t);
    case kCurveEaseIn: return cubicBezier(0.42f, 0.0f, 1.0f, 1.0f, t);
    case kCurveEaseOut: return cubicBezier(0.0f, 0.0f, 0.58f, 1.0f, t);
    case kCurveEaseInOut: return cubicBezier(0.42f, 0.0f, 0.58f, 1.0f, t);
    case kCurveCubicBezier: return cubicBezier(p0, p1, p2, p3, t);
    case kCurveSteps: return stepsEase(p0, p1 != 0.0f, t);
    default: return t;
  }
}

inline void stepSpringSubstepped(
  float& pos,
  float& vel,
  float target,
  float stiffness,
  float damping,
  float mass,
  float stepSec
) {
  float remaining = std::max(0.0f, stepSec);
  while (remaining > 0.0f) {
    const float h = remaining > kSpringFixedDtSec ? kSpringFixedDtSec : remaining;
    const float accel = (-stiffness * (pos - target) - damping * vel) / mass;
    vel += accel * h;
    pos += vel * h;
    remaining -= h;
  }
}

inline float computeDirectedT(float activeElapsedMs, float durationMs, bool reverse, bool alternate) {
  const float rawIter = activeElapsedMs / durationMs;
  const int iterIndex = static_cast<int>(std::floor(rawIter));
  const float localT = std::clamp(rawIter - static_cast<float>(iterIndex), 0.0f, 1.0f);
  const bool isRev = reverse ^ (alternate && ((iterIndex & 1) == 1));
  return isRev ? (1.0f - localT) : localT;
}

inline float computeFinalDirectedT(float iterations, bool reverse, bool alternate) {
  if (!std::isfinite(iterations)) {
    return reverse ? 0.0f : 1.0f;
  }
  const int iterIndex = std::max(0, static_cast<int>(std::ceil(iterations)) - 1);
  const float frac = iterations - std::floor(iterations);
  const float rawEnd = frac > 0.0f ? frac : 1.0f;
  const bool isRev = reverse ^ (alternate && ((iterIndex & 1) == 1));
  return isRev ? (1.0f - rawEnd) : rawEnd;
}

struct DecodedTrack {
  uint32_t propId = 0;
  std::vector<float> offsets;
  std::vector<float> values;
  std::vector<uint32_t> colorValues;
  std::vector<uint32_t> segCurves;
  std::vector<uint32_t> stopFlags;
};

struct DecodedProgram {
  uint32_t animId = 0;
  uint32_t auxNodeId = 0;
  uint32_t kind = kKindTiming;
  uint32_t flags = 0;
  float durationMs = 0.0f;
  float delayMs = 0.0f;
  float iterations = 1.0f;
  uint32_t curveKind = kCurveLinear;
  float p0 = 0.0f;
  float p1 = 0.0f;
  float p2 = 0.0f;
  float p3 = 0.0f;
  float restDelta = kDefaultSpringRest;
  float restSpeed = kDefaultSpringRest;
  std::vector<DecodedTrack> tracks;

  bool isSpring() const { return kind == kKindSpring || curveKind == kCurveSpring; }
  bool reverse() const { return (flags & kFlagDirectionReverse) != 0u; }
  bool alternate() const { return (flags & kFlagDirectionAlternate) != 0u; }
  bool fillForwards() const { return (flags & kFlagFillForwards) != 0u; }
  bool fillBackwards() const { return (flags & kFlagFillBackwards) != 0u; }
  bool commitOnCancel() const { return (flags & kFlagCommitOnCancel) != 0u; }
  bool interruptExisting() const { return (flags & kFlagInterruptExisting) != 0u; }
};

inline bool decodeProgram(const uint8_t* data, size_t len, DecodedProgram& out) {
  if (!data || len < kHeaderBytes || (len & 3u) != 0u) return false;
  if (readU32LE(data + 0) != kMagic) return false;
  if (readU32LE(data + 4) != kVersion) return false;

  const uint32_t animId = readU32LE(data + 8);
  const uint32_t kind = readU32LE(data + 12);
  if (animId == 0u || kind < kKindTiming || kind > kKindSharedElement) return false;

  out = DecodedProgram{};
  out.animId = animId;
  out.kind = kind;
  out.flags = readU32LE(data + 16);
  out.durationMs = nonNegFiniteOrZero(bitsToF32(readU32LE(data + 20)));
  out.delayMs = nonNegFiniteOrZero(bitsToF32(readU32LE(data + 24)));

  const uint32_t rawIterBits = readU32LE(data + 28);
  if (rawIterBits == kIterationsInfiniteBits) {
    out.iterations = std::numeric_limits<float>::infinity();
  } else {
    const float rawIter = bitsToF32(rawIterBits);
    out.iterations = (!std::isfinite(rawIter) || rawIter <= 0.0f) ? 1.0f : rawIter;
  }

  out.curveKind = readU32LE(data + 32);
  out.p0 = finiteOr(bitsToF32(readU32LE(data + 36)), 0.0f);
  out.p1 = finiteOr(bitsToF32(readU32LE(data + 40)), 0.0f);
  out.p2 = finiteOr(bitsToF32(readU32LE(data + 44)), 0.0f);
  out.p3 = finiteOr(bitsToF32(readU32LE(data + 48)), 0.0f);

  const uint32_t restPacked = readU32LE(data + 52);
  const uint32_t rdRaw = restPacked & 0xFFFFu;
  const uint32_t rsRaw = (restPacked >> 16) & 0xFFFFu;
  out.restDelta = rdRaw == 0u ? kDefaultSpringRest : static_cast<float>(rdRaw) / 10000.0f;
  out.restSpeed = rsRaw == 0u ? kDefaultSpringRest : static_cast<float>(rsRaw) / 10000.0f;

  const uint32_t trackCount = readU32LE(data + 56);
  out.auxNodeId = readU32LE(data + 60);
  if (trackCount == 0u) return false;

  // Pass 1: validate bounds
  size_t scan = kHeaderBytes;
  for (uint32_t t = 0; t < trackCount; ++t) {
    if (scan + kTrackHeaderBytes > len) return false;
    const uint32_t stopCount = readU32LE(data + scan + 4);
    if (stopCount < 2u) return false;
    scan += kTrackHeaderBytes;
    if (stopCount > (len - scan) / kStopBytes) return false;
    scan += static_cast<size_t>(stopCount) * kStopBytes;
  }

  // Pass 2: decode
  out.tracks.reserve(trackCount);
  size_t pos = kHeaderBytes;
  for (uint32_t t = 0; t < trackCount; ++t) {
    DecodedTrack tr{};
    tr.propId = readU32LE(data + pos);
    const uint32_t stopCount = readU32LE(data + pos + 4);
    pos += kTrackHeaderBytes;

    const bool isColor = (tr.propId == kPropBackgroundColor);
    tr.offsets.resize(stopCount);
    if (isColor) tr.colorValues.resize(stopCount);
    else tr.values.resize(stopCount);
    tr.segCurves.resize(stopCount);
    tr.stopFlags.resize(stopCount);

    for (uint32_t s = 0; s < stopCount; ++s) {
      tr.offsets[s] = std::clamp(finiteOr(bitsToF32(readU32LE(data + pos)), 0.0f), 0.0f, 1.0f);
      const uint32_t rawVal = readU32LE(data + pos + 4);
      if (isColor) tr.colorValues[s] = rawVal;
      else tr.values[s] = finiteOr(bitsToF32(rawVal), 0.0f);
      tr.segCurves[s] = readU32LE(data + pos + 8);
      tr.stopFlags[s] = readU32LE(data + pos + 12);
      pos += kStopBytes;
    }
    out.tracks.push_back(std::move(tr));
  }
  return true;
}

class NsDesktopAnimHost {
public:
  virtual ~NsDesktopAnimHost() = default;
  virtual bool hasAnimNode(uint32_t nodeId) const = 0;
  virtual float readAnimScalar(uint32_t nodeId, uint32_t propId) const = 0;
  virtual uint32_t readAnimColorRgba(uint32_t nodeId) const = 0;
  virtual void applyAnimScalar(uint32_t nodeId, uint32_t propId, float value) = 0;
  virtual void applyAnimColorRgba(uint32_t nodeId, uint32_t rgba) = 0;
  virtual void emitAnimEvent(uint32_t nodeId, NsDesktopEventType evType, uint32_t animId) = 0;
};

class NsDesktopAnimationEngine {
public:
  explicit NsDesktopAnimationEngine(NsDesktopAnimHost* host) : host_(host) {
    durationScale_ = readEnvDurationScale();
  }

  void setDurationScale(float scale) {
    durationScale_ = (std::isfinite(scale) && scale >= 0.0f) ? scale : 1.0f;
    if (durationScale_ <= 0.0f && host_) {
      for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
        if (!std::isfinite(active_[static_cast<size_t>(i)].program.iterations)) continue;
        ActiveAnim finished = std::move(active_[static_cast<size_t>(i)]);
        active_.erase(active_.begin() + i);
        finalizeAnim(finished);
      }
      if (!hasRunnable()) hasLastTick_ = false;
    }
  }

  float durationScale() const { return durationScale_; }

  bool submitBinary(uint32_t nodeId, const uint8_t* data, size_t len) {
    if (!host_ || nodeId == 0u || !host_->hasAnimNode(nodeId)) return false;
    DecodedProgram program{};
    if (!decodeProgram(data, len, program)) return false;

    std::vector<ActiveTrack> tracks;
    tracks.reserve(program.tracks.size());

    for (const auto& spec : program.tracks) {
      ActiveTrack tr{};
      tr.spec = spec;
      tr.propId = spec.propId;
      tr.isColor = (spec.propId == kPropBackgroundColor);
      tr.fromCurrent = !spec.stopFlags.empty() && ((spec.stopFlags[0] & kStopFlagFromCurrent) != 0u);

      bool inheritedVel = false;
      float priorVel = 0.0f;
      if (program.interruptExisting()) {
        for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
          auto& existing = active_[static_cast<size_t>(i)];
          if (existing.nodeId != nodeId) continue;
          for (int j = static_cast<int>(existing.tracks.size()) - 1; j >= 0; --j) {
            if (existing.tracks[static_cast<size_t>(j)].propId != tr.propId) continue;
            if (existing.program.isSpring() && !inheritedVel) {
              priorVel = existing.tracks[static_cast<size_t>(j)].springVel;
              inheritedVel = true;
            }
            existing.tracks.erase(existing.tracks.begin() + j);
          }
          if (existing.tracks.empty()) {
            const uint32_t cancelledNode = existing.nodeId;
            const uint32_t cancelledId = existing.program.animId;
            active_.erase(active_.begin() + i);
            host_->emitAnimEvent(cancelledNode, NsDesktopEventType::AnimCancel, cancelledId);
          }
        }
      }

      captureInitial(nodeId, tr);
      if (program.isSpring()) {
        tr.springPos = tr.isColor ? 0.0f : tr.valueAt(0);
        tr.springVel = (inheritedVel && program.p3 == 0.0f) ? priorVel : program.p3;
      }
      tracks.push_back(std::move(tr));
    }

    ActiveAnim anim{};
    anim.nodeId = nodeId;
    anim.program = std::move(program);
    anim.tracks = std::move(tracks);

    const uint32_t animId = anim.program.animId;
    host_->emitAnimEvent(nodeId, NsDesktopEventType::AnimStart, animId);

    if (durationScale_ <= 0.0f) {
      finalizeAnim(anim);
      return true;
    }
    anim.program.durationMs *= durationScale_;
    anim.program.delayMs *= durationScale_;

    if (anim.program.delayMs <= 0.0f) {
      if (anim.program.isSpring()) {
        const bool settledNow = applySpringFrame(anim, 0.0f);
        if (settledNow) {
          finalizeAnim(anim);
          return true;
        }
      } else if (anim.program.durationMs <= 0.0f) {
        finalizeAnim(anim);
        return true;
      } else {
        applyTimedTracks(anim, anim.program.reverse() ? 1.0f : 0.0f);
      }
    } else if (anim.program.fillBackwards()) {
      applyTimedTracks(anim, anim.program.reverse() ? 1.0f : 0.0f);
    }

    if (active_.empty()) {
      hasLastTick_ = true;
      lastTick_ = std::chrono::steady_clock::now();
    }
    active_.push_back(std::move(anim));
    return true;
  }

  void control(uint32_t nodeId, uint16_t controlOp, uint32_t animId, uint32_t arg1) {
    if (!host_) return;
    switch (controlOp) {
      case kCtrlCancel:
        cancelMatching(arg1, [nodeId, animId](const ActiveAnim& a) {
          return a.program.animId == animId && (nodeId == 0u || a.nodeId == nodeId);
        });
        break;
      case kCtrlCancelNode:
        cancelMatching(arg1, [nodeId](const ActiveAnim& a) {
          return a.nodeId == nodeId;
        });
        break;
      case kCtrlPause:
        for (auto& a : active_) {
          if (matchesControl(a, nodeId, animId)) a.paused = true;
        }
        break;
      case kCtrlResume:
        for (auto& a : active_) {
          if (matchesControl(a, nodeId, animId)) a.paused = false;
        }
        if (hasRunnable()) {
          hasLastTick_ = true;
          lastTick_ = std::chrono::steady_clock::now();
        }
        break;
      case kCtrlFinish:
        for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
          if (!matchesControl(active_[static_cast<size_t>(i)], nodeId, animId)) continue;
          ActiveAnim finished = std::move(active_[static_cast<size_t>(i)]);
          active_.erase(active_.begin() + i);
          finalizeAnim(finished);
        }
        break;
      case kCtrlSeek: {
        const float progress = std::clamp(finiteOr(bitsToF32(arg1), 0.0f), 0.0f, 1.0f);
        for (auto& a : active_) {
          if (!matchesControl(a, nodeId, animId)) continue;
          if (!host_->hasAnimNode(a.nodeId)) continue;
          if (a.program.isSpring()) {
            const float spanSec = a.program.durationMs > 0.0f
              ? (a.program.durationMs / 1000.0f)
              : kDefaultSeekSpringSpanSec;
            resetSpringTracks(a);
            a.elapsedMs = a.program.delayMs + progress * spanSec * 1000.0f;
            applySpringFrame(a, progress * spanSec);
          } else {
            a.elapsedMs = a.program.delayMs + progress * a.program.durationMs;
            applyTimedTracks(a, a.program.reverse() ? (1.0f - progress) : progress);
          }
        }
        break;
      }
      case kCtrlSetPlaybackRate: {
        const float rate = bitsToF32(arg1);
        if (std::isfinite(rate) && rate >= 0.0f) {
          for (auto& a : active_) {
            if (matchesControl(a, nodeId, animId)) a.playbackRate = rate;
          }
        }
        break;
      }
      default:
        break;
    }
    if (!hasRunnable()) {
      hasLastTick_ = false;
    }
  }

  void onNodeDestroyed(uint32_t nodeId) {
    if (!host_) return;
    for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
      if (active_[static_cast<size_t>(i)].nodeId != nodeId) continue;
      const uint32_t animId = active_[static_cast<size_t>(i)].program.animId;
      active_.erase(active_.begin() + i);
      host_->emitAnimEvent(nodeId, NsDesktopEventType::AnimCancel, animId);
    }
    if (!hasRunnable()) hasLastTick_ = false;
  }

  void clear() {
    active_.clear();
    hasLastTick_ = false;
  }

  bool hasRunnable() const {
    for (const auto& a : active_) {
      if (!a.paused) return true;
    }
    return false;
  }

  uint32_t activeCount() const {
    return static_cast<uint32_t>(active_.size());
  }

  bool tickNow() {
    if (!hasRunnable()) {
      hasLastTick_ = false;
      return false;
    }
    const auto now = std::chrono::steady_clock::now();
    float dtSec = 0.0f;
    if (hasLastTick_) {
      const double raw = std::chrono::duration<double>(now - lastTick_).count();
      if (raw > 0.0) {
        dtSec = static_cast<float>(std::min<double>(raw, static_cast<double>(kMaxFrameDtSec)));
      }
    }
    lastTick_ = now;
    hasLastTick_ = true;
    if (dtSec <= 0.0f) return false;
    return tick(dtSec);
  }

  bool tick(float dtSec) {
    if (!host_ || active_.empty()) return false;
    const float clampedSec = std::clamp(dtSec, 0.0f, kMaxFrameDtSec);
    const float dtMs = clampedSec * 1000.0f;
    bool updatedAny = false;

    for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
      auto& a = active_[static_cast<size_t>(i)];
      if (a.paused) continue;
      if (!host_->hasAnimNode(a.nodeId)) {
        const uint32_t nid = a.nodeId;
        const uint32_t aid = a.program.animId;
        active_.erase(active_.begin() + i);
        host_->emitAnimEvent(nid, NsDesktopEventType::AnimCancel, aid);
        continue;
      }
      if (a.playbackRate <= 0.0f) continue;

      a.elapsedMs += dtMs * a.playbackRate;
      const float activeElapsed = a.elapsedMs - a.program.delayMs;
      if (activeElapsed < 0.0f) {
        if (a.program.fillBackwards()) {
          applyTimedTracks(a, a.program.reverse() ? 1.0f : 0.0f);
          updatedAny = true;
        }
        continue;
      }

      updatedAny = true;
      if (a.program.isSpring()) {
        if (applySpringFrame(a, clampedSec * a.playbackRate)) {
          ActiveAnim finished = std::move(active_[static_cast<size_t>(i)]);
          active_.erase(active_.begin() + i);
          finalizeAnim(finished);
        }
      } else {
        const float total = std::isfinite(a.program.iterations)
          ? (a.program.durationMs * a.program.iterations)
          : std::numeric_limits<float>::infinity();
        if (a.program.durationMs <= 0.0f || activeElapsed >= total) {
          ActiveAnim finished = std::move(active_[static_cast<size_t>(i)]);
          active_.erase(active_.begin() + i);
          finalizeAnim(finished);
        } else {
          const float directedT = computeDirectedT(
            activeElapsed, a.program.durationMs, a.program.reverse(), a.program.alternate()
          );
          applyTimedTracks(a, directedT);
        }
      }
    }

    if (!hasRunnable()) {
      hasLastTick_ = false;
    }
    return updatedAny;
  }

private:
  struct ActiveTrack {
    DecodedTrack spec;
    uint32_t propId = 0;
    bool isColor = false;
    bool fromCurrent = false;
    float initialFloat = 0.0f;
    uint32_t initialColor = 0u;
    bool hasInitial = false;
    float springPos = 0.0f;
    float springVel = 0.0f;
    bool settled = false;

    float valueAt(size_t index) const {
      return (index == 0 && fromCurrent) ? initialFloat : spec.values[index];
    }
    uint32_t colorAt(size_t index) const {
      return (index == 0 && fromCurrent) ? initialColor : spec.colorValues[index];
    }
  };

  struct ActiveAnim {
    uint32_t nodeId = 0;
    DecodedProgram program;
    std::vector<ActiveTrack> tracks;
    float elapsedMs = 0.0f;
    float playbackRate = 1.0f;
    bool paused = false;
  };

  static bool matchesControl(const ActiveAnim& a, uint32_t nodeId, uint32_t animId) {
    return a.program.animId == animId && (nodeId == 0u || a.nodeId == nodeId);
  }

  template <typename Pred>
  void cancelMatching(uint32_t arg1, Pred&& pred) {
    for (int i = static_cast<int>(active_.size()) - 1; i >= 0; --i) {
      if (!pred(active_[static_cast<size_t>(i)])) continue;
      ActiveAnim cancelled = std::move(active_[static_cast<size_t>(i)]);
      active_.erase(active_.begin() + i);
      const bool commit = ((arg1 & 1u) != 0u) || cancelled.program.commitOnCancel();
      if (!commit && host_->hasAnimNode(cancelled.nodeId)) {
        revertAnim(cancelled);
      }
      host_->emitAnimEvent(cancelled.nodeId, NsDesktopEventType::AnimCancel, cancelled.program.animId);
    }
  }

  void captureInitial(uint32_t nodeId, ActiveTrack& tr) {
    if (tr.hasInitial) return;
    tr.hasInitial = true;
    if (tr.isColor) tr.initialColor = host_->readAnimColorRgba(nodeId);
    else tr.initialFloat = host_->readAnimScalar(nodeId, tr.propId);
  }

  void revertAnim(const ActiveAnim& anim) {
    for (const auto& tr : anim.tracks) {
      if (!tr.hasInitial) continue;
      if (tr.isColor) host_->applyAnimColorRgba(anim.nodeId, tr.initialColor);
      else host_->applyAnimScalar(anim.nodeId, tr.propId, tr.initialFloat);
    }
  }

  void finalizeAnim(ActiveAnim& anim) {
    if (host_->hasAnimNode(anim.nodeId)) {
      if (!anim.program.fillForwards()) {
        revertAnim(anim);
      } else if (anim.program.isSpring()) {
        for (auto& tr : anim.tracks) {
          const size_t last = tr.spec.offsets.size() - 1;
          tr.settled = true;
          tr.springVel = 0.0f;
          if (tr.isColor) {
            tr.springPos = 1.0f;
            host_->applyAnimColorRgba(anim.nodeId, tr.colorAt(last));
          } else {
            const float target = tr.valueAt(last);
            tr.springPos = target;
            host_->applyAnimScalar(anim.nodeId, tr.propId, target);
          }
        }
      } else {
        const float finalT = computeFinalDirectedT(
          anim.program.iterations, anim.program.reverse(), anim.program.alternate()
        );
        applyTimedTracks(anim, finalT);
      }
    }
    host_->emitAnimEvent(anim.nodeId, NsDesktopEventType::AnimFinish, anim.program.animId);
  }

  void applyTimedTracks(const ActiveAnim& anim, float directedT) {
    const float tClamped = std::clamp(directedT, 0.0f, 1.0f);
    for (const auto& tr : anim.tracks) {
      const auto& offsets = tr.spec.offsets;
      const size_t last = offsets.size() - 1;
      size_t seg = last - 1;
      for (size_t s = 0; s < last; ++s) {
        if (tClamped <= offsets[s + 1]) {
          seg = s;
          break;
        }
      }
      const float off0 = offsets[seg];
      const float off1 = offsets[seg + 1];
      const float span = off1 - off0;
      const float localT = span <= 0.0f
        ? (tClamped >= off1 ? 1.0f : 0.0f)
        : std::clamp((tClamped - off0) / span, 0.0f, 1.0f);
      const uint32_t segCurve = tr.spec.segCurves[seg];
      const uint32_t curve = (segCurve == kSegCurveInherit) ? anim.program.curveKind : segCurve;
      const float eased = evaluateCurve(
        curve, anim.program.p0, anim.program.p1, anim.program.p2, anim.program.p3, localT
      );
      if (tr.isColor) {
        host_->applyAnimColorRgba(
          anim.nodeId, lerpRgba(tr.colorAt(seg), tr.colorAt(seg + 1), eased)
        );
      } else {
        const float v0 = tr.valueAt(seg);
        const float v1 = tr.valueAt(seg + 1);
        host_->applyAnimScalar(anim.nodeId, tr.propId, v0 + (v1 - v0) * eased);
      }
    }
  }

  void resetSpringTracks(ActiveAnim& anim) {
    for (auto& tr : anim.tracks) {
      tr.springPos = tr.isColor ? 0.0f : tr.valueAt(0);
      tr.springVel = anim.program.p3;
      tr.settled = false;
    }
  }

  bool applySpringFrame(ActiveAnim& anim, float stepSec) {
    const float stiffness = anim.program.p0 > 0.0f ? anim.program.p0 : 100.0f;
    const float damping = anim.program.p1 >= 0.0f ? anim.program.p1 : 10.0f;
    const float mass = anim.program.p2 > 0.0f ? anim.program.p2 : 1.0f;
    bool allSettled = true;
    for (auto& tr : anim.tracks) {
      const size_t last = tr.spec.offsets.size() - 1;
      const float target = tr.isColor ? 1.0f : tr.valueAt(last);
      if (!tr.settled) {
        stepSpringSubstepped(tr.springPos, tr.springVel, target, stiffness, damping, mass, stepSec);
        if (std::fabs(tr.springPos - target) <= anim.program.restDelta &&
            std::fabs(tr.springVel) <= anim.program.restSpeed) {
          tr.springPos = target;
          tr.springVel = 0.0f;
          tr.settled = true;
        }
      }
      if (tr.isColor) {
        host_->applyAnimColorRgba(
          anim.nodeId, lerpRgba(tr.colorAt(0), tr.colorAt(last), tr.springPos)
        );
      } else {
        host_->applyAnimScalar(anim.nodeId, tr.propId, tr.springPos);
      }
      if (!tr.settled) allSettled = false;
    }
    return allSettled;
  }

  static float readEnvDurationScale() {
#if defined(_MSC_VER)
    char* raw = nullptr;
    size_t len = 0;
    if (_dupenv_s(&raw, &len, "NS_ANIMATOR_DURATION_SCALE") != 0 || !raw) {
      return 1.0f;
    }
    char* endPtr = nullptr;
    const float parsed = std::strtof(raw, &endPtr);
    std::free(raw);
    if (endPtr && endPtr != raw && std::isfinite(parsed) && parsed >= 0.0f) {
      return parsed;
    }
    return 1.0f;
#else
    const char* raw = std::getenv("NS_ANIMATOR_DURATION_SCALE");
    if (!raw || raw[0] == '\0') return 1.0f;
    char* endPtr = nullptr;
    const float parsed = std::strtof(raw, &endPtr);
    if (endPtr && endPtr != raw && std::isfinite(parsed) && parsed >= 0.0f) {
      return parsed;
    }
    return 1.0f;
#endif
  }

  NsDesktopAnimHost* host_ = nullptr;
  std::vector<ActiveAnim> active_;
  float durationScale_ = 1.0f;
  bool hasLastTick_ = false;
  std::chrono::steady_clock::time_point lastTick_{};
};

} // namespace anim
} // namespace ns::desktop
