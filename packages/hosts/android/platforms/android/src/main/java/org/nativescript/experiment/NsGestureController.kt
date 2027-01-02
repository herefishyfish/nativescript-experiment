package org.nativescript.experiment

import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.view.ViewConfiguration
import androidx.core.view.GestureDetectorCompat
import org.json.JSONObject
import java.lang.ref.WeakReference
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * Native `0xA8` gesture recognizer controller (tap, doubleTap, longPress, pan, pinch, swipe, rotation).
 * Shared across all registered [NsNodeBackend]s via [NsAndroidRuntime].
 */
internal class NsGestureController(
    private val getDensity: () -> Float,
    private val resolveNativeView: (Int) -> View?,
    private val isNodeClickable: (Int) -> Boolean,
    private val notifyBackendClickable: (Int, Boolean) -> Unit,
    private val emitNodeValueEvent: (Int, String, String) -> Unit,
) {
    private class NodeGestureState(val nodeId: Int) {
        var enabledMask: Int = 0
        var swipeDirectionMask: Int =
            NsAndroidRuntime.SWIPE_DIR_RIGHT or
                NsAndroidRuntime.SWIPE_DIR_LEFT or
                NsAndroidRuntime.SWIPE_DIR_UP or
                NsAndroidRuntime.SWIPE_DIR_DOWN
        var touchListener: View.OnTouchListener? = null
        var attachedViewRef: WeakReference<View>? = null
    }

    private val gestureStates = ConcurrentHashMap<Int, NodeGestureState>()

    fun hasGestureState(nodeId: Int): Boolean =
        gestureStates.isNotEmpty() && gestureStates.containsKey(nodeId)

    fun onNodeDestroyed(nodeId: Int) {
        if (gestureStates.isNotEmpty()) {
            gestureStates.remove(nodeId)
        }
    }

    fun reattachIfPresent(nodeId: Int, view: View) {
        if (gestureStates.isNotEmpty() && gestureStates.containsKey(nodeId)) {
            attachListenerToView(nodeId, view)
        }
    }

    private fun gestureNameForType(type: Int): String = when (type) {
        NsAndroidRuntime.GESTURE_TAP -> "tap"
        NsAndroidRuntime.GESTURE_DOUBLE_TAP -> "doubleTap"
        NsAndroidRuntime.GESTURE_LONG_PRESS -> "longPress"
        NsAndroidRuntime.GESTURE_PAN -> "pan"
        NsAndroidRuntime.GESTURE_PINCH -> "pinch"
        NsAndroidRuntime.GESTURE_SWIPE -> "swipe"
        NsAndroidRuntime.GESTURE_ROTATION -> "rotation"
        else -> "unknown"
    }

    private fun roundDp2(value: Float): Double = (value * 100.0).roundToInt() / 100.0

    private fun emitGestureJson(
        nodeId: Int,
        type: Int,
        state: Int,
        xDp: Float,
        yDp: Float,
        deltaXDp: Float? = null,
        deltaYDp: Float? = null,
        scale: Float? = null,
        rotationDeg: Float? = null,
        direction: Int? = null,
    ) {
        val obj = JSONObject()
        obj.put("type", type)
        obj.put("name", gestureNameForType(type))
        obj.put("state", state)
        obj.put("x", roundDp2(xDp))
        obj.put("y", roundDp2(yDp))
        if (deltaXDp != null) obj.put("deltaX", roundDp2(deltaXDp))
        if (deltaYDp != null) obj.put("deltaY", roundDp2(deltaYDp))
        if (scale != null) obj.put("scale", (scale * 1000.0).roundToInt() / 1000.0)
        if (rotationDeg != null) obj.put("rotation", roundDp2(rotationDeg))
        if (direction != null) obj.put("direction", direction)
        obj.put("timestamp", System.currentTimeMillis())
        emitNodeValueEvent(nodeId, "gesture", obj.toString())
    }

    fun handleWidgetProp(nodeId: Int, propId: Int, arg0: Int, arg1: Int) {
        if (nodeId == 0) return
        val gType = arg0
        if (gType !in NsAndroidRuntime.GESTURE_TAP..NsAndroidRuntime.GESTURE_ROTATION) return
        val bit = 1 shl gType
        when (propId) {
            NsAndroidRuntime.GESTURE_PROP_ENABLE -> {
                val state = gestureStates.computeIfAbsent(nodeId) { NodeGestureState(nodeId) }
                state.enabledMask = state.enabledMask or bit
                if (gType == NsAndroidRuntime.GESTURE_SWIPE && arg1 != 0) {
                    state.swipeDirectionMask = arg1
                }
                val view = resolveNativeView(nodeId)
                if (view != null) {
                    attachListenerToView(nodeId, view)
                }
            }
            NsAndroidRuntime.GESTURE_PROP_DISABLE -> {
                val state = gestureStates[nodeId] ?: return
                state.enabledMask = state.enabledMask and bit.inv()
                if (state.enabledMask == 0) {
                    gestureStates.remove(nodeId)
                    val view = state.attachedViewRef?.get() ?: resolveNativeView(nodeId)
                    state.touchListener = null
                    state.attachedViewRef = null
                    if (view != null) {
                        view.setOnTouchListener(null)
                        if (isNodeClickable(nodeId)) {
                            notifyBackendClickable(nodeId, true)
                        }
                    }
                }
            }
        }
    }

    fun attachListenerToView(nodeId: Int, view: View) {
        val state = gestureStates[nodeId] ?: return
        if (state.attachedViewRef?.get() === view && state.touchListener != null) {
            view.setOnTouchListener(state.touchListener)
            return
        }
        val ctx = view.context
        val touchSlop = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat().coerceAtLeast(8f)
        val swipeMinDistPx = 36f * getDensity()
        val swipeMinVelPx = 120f * getDensity()

        var panActive = false
        var panDownX = 0f
        var panDownY = 0f
        var panLastX = 0f
        var panLastY = 0f
        var rotActive = false
        var rotStartAngleDeg = 0f
        var rotLastAngleDeg = 0f
        var pinchActive = false
        var hasPrePressAlpha = false
        var prePressAlpha = 1f

        val gestureDetector = GestureDetectorCompat(
            ctx,
            object : GestureDetector.SimpleOnGestureListener() {
                override fun onDown(e: MotionEvent): Boolean = true

                override fun onSingleTapUp(e: MotionEvent): Boolean {
                    val hasTap = (state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_TAP)) != 0
                    val hasDouble = (state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_DOUBLE_TAP)) != 0
                    if (hasTap && !hasDouble) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_TAP,
                            NsAndroidRuntime.GESTURE_STATE_ENDED,
                            e.x / d,
                            e.y / d,
                        )
                    }
                    return false
                }

                override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                    val hasTap = (state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_TAP)) != 0
                    val hasDouble = (state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_DOUBLE_TAP)) != 0
                    if (hasTap && hasDouble) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_TAP,
                            NsAndroidRuntime.GESTURE_STATE_ENDED,
                            e.x / d,
                            e.y / d,
                        )
                    }
                    return false
                }

                override fun onDoubleTap(e: MotionEvent): Boolean {
                    if ((state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_DOUBLE_TAP)) != 0) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_DOUBLE_TAP,
                            NsAndroidRuntime.GESTURE_STATE_ENDED,
                            e.x / d,
                            e.y / d,
                        )
                        return true
                    }
                    return false
                }

                override fun onLongPress(e: MotionEvent) {
                    if ((state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_LONG_PRESS)) != 0) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_LONG_PRESS,
                            NsAndroidRuntime.GESTURE_STATE_ENDED,
                            e.x / d,
                            e.y / d,
                        )
                    }
                }

                override fun onFling(
                    e1: MotionEvent?,
                    e2: MotionEvent,
                    velocityX: Float,
                    velocityY: Float,
                ): Boolean {
                    if ((state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_SWIPE)) == 0 || e1 == null) {
                        return false
                    }
                    val dx = e2.x - e1.x
                    val dy = e2.y - e1.y
                    val absDx = abs(dx)
                    val absDy = abs(dy)
                    val dir = if (absDx >= absDy) {
                        if (absDx >= swipeMinDistPx && abs(velocityX) >= swipeMinVelPx) {
                            if (dx > 0f) NsAndroidRuntime.SWIPE_DIR_RIGHT else NsAndroidRuntime.SWIPE_DIR_LEFT
                        } else {
                            0
                        }
                    } else {
                        if (absDy >= swipeMinDistPx && abs(velocityY) >= swipeMinVelPx) {
                            if (dy > 0f) NsAndroidRuntime.SWIPE_DIR_DOWN else NsAndroidRuntime.SWIPE_DIR_UP
                        } else {
                            0
                        }
                    }
                    if (dir != 0 && (state.swipeDirectionMask and dir) != 0) {
                        val d = getDensity()
                        emitGestureJson(
                            nodeId = nodeId,
                            type = NsAndroidRuntime.GESTURE_SWIPE,
                            state = NsAndroidRuntime.GESTURE_STATE_ENDED,
                            xDp = e2.x / d,
                            yDp = e2.y / d,
                            deltaXDp = dx / d,
                            deltaYDp = dy / d,
                            direction = dir,
                        )
                        return true
                    }
                    return false
                }
            },
        )
        gestureDetector.setIsLongpressEnabled(true)

        val scaleDetector = ScaleGestureDetector(
            ctx,
            object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                private var cumulativeScale = 1f

                override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                    if ((state.enabledMask and (1 shl NsAndroidRuntime.GESTURE_PINCH)) == 0) return false
                    pinchActive = true
                    cumulativeScale = 1f
                    view.parent?.requestDisallowInterceptTouchEvent(true)
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = NsAndroidRuntime.GESTURE_PINCH,
                        state = NsAndroidRuntime.GESTURE_STATE_BEGAN,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                    return true
                }

                override fun onScale(detector: ScaleGestureDetector): Boolean {
                    if (!pinchActive) return false
                    cumulativeScale *= detector.scaleFactor
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = NsAndroidRuntime.GESTURE_PINCH,
                        state = NsAndroidRuntime.GESTURE_STATE_CHANGED,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                    return true
                }

                override fun onScaleEnd(detector: ScaleGestureDetector) {
                    if (!pinchActive) return
                    pinchActive = false
                    view.parent?.requestDisallowInterceptTouchEvent(false)
                    val d = getDensity()
                    emitGestureJson(
                        nodeId = nodeId,
                        type = NsAndroidRuntime.GESTURE_PINCH,
                        state = NsAndroidRuntime.GESTURE_STATE_ENDED,
                        xDp = detector.focusX / d,
                        yDp = detector.focusY / d,
                        scale = cumulativeScale,
                    )
                }
            },
        )

        val listener = View.OnTouchListener { v, event ->
            val mask = state.enabledMask
            if (mask == 0) return@OnTouchListener false
            val d = getDensity()
            val action = event.actionMasked

            // Preserve subtle press feedback when view is also clickable without clobbering CSS opacity
            if (isNodeClickable(nodeId)) {
                when (action) {
                    MotionEvent.ACTION_DOWN -> {
                        if (!hasPrePressAlpha) {
                            prePressAlpha = v.alpha
                            hasPrePressAlpha = true
                        }
                        v.alpha = (prePressAlpha * 0.85f).coerceIn(0f, 1f)
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        if (hasPrePressAlpha) {
                            v.alpha = prePressAlpha
                            hasPrePressAlpha = false
                        }
                    }
                }
            }

            if ((mask and (1 shl NsAndroidRuntime.GESTURE_PINCH)) != 0) {
                scaleDetector.onTouchEvent(event)
            }

            // 2-finger rotation tracking
            if ((mask and (1 shl NsAndroidRuntime.GESTURE_ROTATION)) != 0) {
                if (event.pointerCount >= 2) {
                    val angle = Math.toDegrees(
                        atan2(
                            (event.getY(1) - event.getY(0)).toDouble(),
                            (event.getX(1) - event.getX(0)).toDouble(),
                        ),
                    ).toFloat()
                    val mx = (event.getX(0) + event.getX(1)) * 0.5f / d
                    val my = (event.getY(0) + event.getY(1)) * 0.5f / d
                    if (!rotActive) {
                        rotActive = true
                        rotStartAngleDeg = angle
                        rotLastAngleDeg = 0f
                        v.parent?.requestDisallowInterceptTouchEvent(true)
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_ROTATION,
                            NsAndroidRuntime.GESTURE_STATE_BEGAN,
                            mx,
                            my,
                            rotationDeg = 0f,
                        )
                    } else if (action == MotionEvent.ACTION_MOVE) {
                        rotLastAngleDeg = angle - rotStartAngleDeg
                        emitGestureJson(
                            nodeId,
                            NsAndroidRuntime.GESTURE_ROTATION,
                            NsAndroidRuntime.GESTURE_STATE_CHANGED,
                            mx,
                            my,
                            rotationDeg = rotLastAngleDeg,
                        )
                    }
                } else if (rotActive && (
                        action == MotionEvent.ACTION_POINTER_UP ||
                            action == MotionEvent.ACTION_UP ||
                            action == MotionEvent.ACTION_CANCEL
                        )
                ) {
                    rotActive = false
                    v.parent?.requestDisallowInterceptTouchEvent(false)
                    val endState = if (action == MotionEvent.ACTION_CANCEL) {
                        NsAndroidRuntime.GESTURE_STATE_CANCELLED
                    } else {
                        NsAndroidRuntime.GESTURE_STATE_ENDED
                    }
                    emitGestureJson(
                        nodeId,
                        NsAndroidRuntime.GESTURE_ROTATION,
                        endState,
                        event.x / d,
                        event.y / d,
                        rotationDeg = rotLastAngleDeg,
                    )
                }
            }

            // 1-finger pan tracking
            if ((mask and (1 shl NsAndroidRuntime.GESTURE_PAN)) != 0) {
                when (action) {
                    MotionEvent.ACTION_DOWN -> {
                        panActive = false
                        panDownX = event.x
                        panDownY = event.y
                        panLastX = event.x
                        panLastY = event.y
                    }
                    MotionEvent.ACTION_MOVE -> {
                        if (event.pointerCount == 1 && !pinchActive && !rotActive) {
                            val dx = event.x - panDownX
                            val dy = event.y - panDownY
                            if (!panActive && hypot(dx.toDouble(), dy.toDouble()) >= touchSlop) {
                                panActive = true
                                v.parent?.requestDisallowInterceptTouchEvent(true)
                                emitGestureJson(
                                    nodeId,
                                    NsAndroidRuntime.GESTURE_PAN,
                                    NsAndroidRuntime.GESTURE_STATE_BEGAN,
                                    event.x / d,
                                    event.y / d,
                                    deltaXDp = dx / d,
                                    deltaYDp = dy / d,
                                )
                            } else if (panActive) {
                                emitGestureJson(
                                    nodeId,
                                    NsAndroidRuntime.GESTURE_PAN,
                                    NsAndroidRuntime.GESTURE_STATE_CHANGED,
                                    event.x / d,
                                    event.y / d,
                                    deltaXDp = dx / d,
                                    deltaYDp = dy / d,
                                )
                            }
                            panLastX = event.x
                            panLastY = event.y
                        }
                    }
                    MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                        if (panActive) {
                            panActive = false
                            v.parent?.requestDisallowInterceptTouchEvent(false)
                            val dx = event.x - panDownX
                            val dy = event.y - panDownY
                            val endState = if (action == MotionEvent.ACTION_CANCEL) {
                                NsAndroidRuntime.GESTURE_STATE_CANCELLED
                            } else {
                                NsAndroidRuntime.GESTURE_STATE_ENDED
                            }
                            emitGestureJson(
                                nodeId,
                                NsAndroidRuntime.GESTURE_PAN,
                                endState,
                                event.x / d,
                                event.y / d,
                                deltaXDp = dx / d,
                                deltaYDp = dy / d,
                            )
                        }
                    }
                }
            }

            gestureDetector.onTouchEvent(event)

            val needsContinuous = (
                mask and (
                    (1 shl NsAndroidRuntime.GESTURE_PAN) or
                        (1 shl NsAndroidRuntime.GESTURE_PINCH) or
                        (1 shl NsAndroidRuntime.GESTURE_ROTATION)
                    )
                ) != 0
            // Return true on active continuous gestures, or on ACTION_DOWN for non-clickable views so
            // Android keeps delivering MOVE/UP events to our GestureDetector without breaking normal onClick.
            if (panActive || pinchActive || rotActive) {
                true
            } else if (!v.isClickable && action == MotionEvent.ACTION_DOWN) {
                true
            } else if (needsContinuous && action == MotionEvent.ACTION_DOWN) {
                false
            } else {
                false
            }
        }

        state.touchListener = listener
        state.attachedViewRef = WeakReference(view)
        view.setOnTouchListener(listener)
    }
}
