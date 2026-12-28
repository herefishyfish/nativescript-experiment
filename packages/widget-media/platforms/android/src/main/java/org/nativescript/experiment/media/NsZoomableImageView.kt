package org.nativescript.experiment.media

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Matrix
import android.graphics.RectF
import android.graphics.drawable.Drawable
import android.view.GestureDetector
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.VelocityTracker
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import android.widget.OverScroller
import androidx.appcompat.widget.AppCompatImageView
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * Hardware-accelerated pinch-to-zoom, double-tap-to-zoom, pan/fling, and vertical
 * swipe-to-dismiss `ImageView` engineered for smooth handoff inside `ViewPager2`.
 */
internal class NsZoomableImageView(context: Context) : AppCompatImageView(context) {
    private val density = resources.displayMetrics.density.coerceAtLeast(1f)
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()

    private val baseMatrix = Matrix()
    private val drawMatrix = Matrix()
    private val matrixValues = FloatArray(9)
    private val displayRect = RectF()

    private var minScale = 1f
    private var maxScale = 4.5f
    private var midScale = 2.5f
    private var currentScale = 1f
    private var hasDrawableSize = false
    private var lastDrawableW = 0
    private var lastDrawableH = 0

    private var zoomAnimator: ValueAnimator? = null
    private val scroller = OverScroller(context)
    private var lastFlingX = 0
    private var lastFlingY = 0
    private var flingActive = false

    // Vertical drag-to-dismiss state (active only at scale == 1.0)
    private var downX = 0f
    private var downY = 0f
    private var isVerticalDragging = false
    private var verticalDragY = 0f
    private var velocityTracker: VelocityTracker? = null

    var onSingleTap: (() -> Unit)? = null
    var onVerticalDrag: ((offsetY: Float, progress: Float) -> Unit)? = null
    var onVerticalDragEnd: ((offsetY: Float, velocityY: Float) -> Unit)? = null

    private val flingRunnable = object : Runnable {
        override fun run() {
            if (!flingActive) return
            if (scroller.computeScrollOffset()) {
                val curX = scroller.currX
                val curY = scroller.currY
                val dx = (curX - lastFlingX).toFloat()
                val dy = (curY - lastFlingY).toFloat()
                lastFlingX = curX
                lastFlingY = curY
                if (dx != 0f || dy != 0f) {
                    drawMatrix.postTranslate(dx, dy)
                    clampTranslation()
                    imageMatrix = drawMatrix
                }
                postOnAnimation(this)
            } else {
                flingActive = false
            }
        }
    }

    private val scaleDetector = ScaleGestureDetector(
        context,
        object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
            override fun onScaleBegin(detector: ScaleGestureDetector): Boolean {
                cancelAnimations()
                isVerticalDragging = false
                parent?.requestDisallowInterceptTouchEvent(true)
                return true
            }

            override fun onScale(detector: ScaleGestureDetector): Boolean {
                val factor = detector.scaleFactor
                if (!factor.isFinite() || factor <= 0f) return false
                val target = (currentScale * factor).coerceIn(0.85f, maxScale * 1.15f)
                val applied = target / currentScale
                currentScale = target
                drawMatrix.postScale(applied, applied, detector.focusX, detector.focusY)
                clampTranslation()
                imageMatrix = drawMatrix
                return true
            }

            override fun onScaleEnd(detector: ScaleGestureDetector) {
                if (currentScale < minScale) {
                    animateZoomTo(minScale, detector.focusX, detector.focusY)
                } else if (currentScale > maxScale) {
                    animateZoomTo(maxScale, detector.focusX, detector.focusY)
                }
            }
        },
    )

    private val gestureDetector = GestureDetector(
        context,
        object : GestureDetector.SimpleOnGestureListener() {
            override fun onDown(e: MotionEvent): Boolean = true

            override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                onSingleTap?.invoke()
                return true
            }

            override fun onDoubleTap(e: MotionEvent): Boolean {
                cancelAnimations()
                val target = if (currentScale > 1.35f) minScale else midScale
                animateZoomTo(target, e.x, e.y)
                return true
            }

            override fun onScroll(
                e1: MotionEvent?,
                e2: MotionEvent,
                distanceX: Float,
                distanceY: Float,
            ): Boolean {
                if (scaleDetector.isInProgress || isVerticalDragging) return false
                if (currentScale <= 1.01f) return false

                drawMatrix.postTranslate(-distanceX, -distanceY)
                val clamped = clampTranslationWithEdgeCheck()
                imageMatrix = drawMatrix

                // If user hits left/right edge while scrolling mostly horizontally, yield to ViewPager2.
                val horizontalIntent = abs(distanceX) > abs(distanceY) * 1.25f
                val hitEdge = (distanceX < 0f && clamped.atLeftEdge) || (distanceX > 0f && clamped.atRightEdge)
                parent?.requestDisallowInterceptTouchEvent(!(horizontalIntent && hitEdge))
                return true
            }

            override fun onFling(
                e1: MotionEvent?,
                e2: MotionEvent,
                velocityX: Float,
                velocityY: Float,
            ): Boolean {
                if (currentScale <= 1.01f || isVerticalDragging) return false
                val rect = getDisplayRect() ?: return false
                val viewW = width.toFloat()
                val viewH = height.toFloat()
                if (viewW <= 0f || viewH <= 0f) return false

                val minX = if (rect.width() > viewW) (viewW - rect.width()).roundToInt() else 0
                val maxX = 0
                val minY = if (rect.height() > viewH) (viewH - rect.height()).roundToInt() else 0
                val maxY = 0
                val startX = rect.left.roundToInt().coerceIn(minX, maxX)
                val startY = rect.top.roundToInt().coerceIn(minY, maxY)

                if (minX == maxX && minY == maxY) return false
                scroller.forceFinished(true)
                lastFlingX = startX
                lastFlingY = startY
                scroller.fling(
                    startX,
                    startY,
                    velocityX.roundToInt(),
                    velocityY.roundToInt(),
                    minX,
                    maxX,
                    minY,
                    maxY,
                )
                flingActive = true
                postOnAnimation(flingRunnable)
                return true
            }
        },
    )

    init {
        scaleType = ScaleType.MATRIX
        isClickable = true
        isFocusable = true
    }

    fun resetZoom() {
        cancelAnimations()
        currentScale = 1f
        isVerticalDragging = false
        verticalDragY = 0f
        updateBaseMatrix(preserveZoom = false)
    }

    override fun setImageDrawable(drawable: Drawable?) {
        val prevW = lastDrawableW
        val prevH = lastDrawableH
        super.setImageDrawable(drawable)
        val newW = drawable?.intrinsicWidth ?: 0
        val newH = drawable?.intrinsicHeight ?: 0
        val sameAspect =
            prevW > 0 && prevH > 0 && newW > 0 && newH > 0 &&
                abs((prevW.toFloat() / prevH) - (newW.toFloat() / newH)) < 0.08f
        updateBaseMatrix(preserveZoom = sameAspect && currentScale > 1.01f)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w != oldw || h != oldh) {
            updateBaseMatrix(preserveZoom = false)
        }
    }

    private fun updateBaseMatrix(preserveZoom: Boolean) {
        val d = drawable
        val viewW = width.toFloat()
        val viewH = height.toFloat()
        if (d == null || viewW <= 0f || viewH <= 0f) {
            hasDrawableSize = false
            return
        }
        val dw = d.intrinsicWidth.toFloat()
        val dh = d.intrinsicHeight.toFloat()
        if (dw <= 0f || dh <= 0f) {
            hasDrawableSize = false
            return
        }
        lastDrawableW = d.intrinsicWidth
        lastDrawableH = d.intrinsicHeight
        hasDrawableSize = true

        val fitScale = min(viewW / dw, viewH / dh)
        val dx = (viewW - dw * fitScale) * 0.5f
        val dy = (viewH - dh * fitScale) * 0.5f

        val savedScale = if (preserveZoom) currentScale else 1f
        val prevRect = if (preserveZoom) getDisplayRect() else null

        baseMatrix.reset()
        baseMatrix.postScale(fitScale, fitScale)
        baseMatrix.postTranslate(dx, dy)

        drawMatrix.set(baseMatrix)
        currentScale = savedScale
        if (preserveZoom && savedScale > 1.01f) {
            val pivotX = prevRect?.centerX() ?: (viewW * 0.5f)
            val pivotY = prevRect?.centerY() ?: (viewH * 0.5f)
            drawMatrix.postScale(savedScale, savedScale, pivotX, pivotY)
            clampTranslation()
        }
        imageMatrix = drawMatrix
    }

    private fun getDisplayRect(): RectF? {
        val d = drawable ?: return null
        val dw = d.intrinsicWidth.toFloat()
        val dh = d.intrinsicHeight.toFloat()
        if (dw <= 0f || dh <= 0f) return null
        displayRect.set(0f, 0f, dw, dh)
        drawMatrix.mapRect(displayRect)
        return displayRect
    }

    private data class EdgeClampResult(val atLeftEdge: Boolean, val atRightEdge: Boolean)

    private fun clampTranslation() {
        clampTranslationWithEdgeCheck()
    }

    private fun clampTranslationWithEdgeCheck(): EdgeClampResult {
        val rect = getDisplayRect() ?: return EdgeClampResult(true, true)
        val viewW = width.toFloat()
        val viewH = height.toFloat()
        if (viewW <= 0f || viewH <= 0f) return EdgeClampResult(true, true)

        var deltaX = 0f
        var deltaY = 0f

        if (rect.width() <= viewW) {
            deltaX = (viewW - rect.width()) * 0.5f - rect.left
        } else if (rect.left > 0f) {
            deltaX = -rect.left
        } else if (rect.right < viewW) {
            deltaX = viewW - rect.right
        }

        if (rect.height() <= viewH) {
            deltaY = (viewH - rect.height()) * 0.5f - rect.top
        } else if (rect.top > 0f) {
            deltaY = -rect.top
        } else if (rect.bottom < viewH) {
            deltaY = viewH - rect.bottom
        }

        if (deltaX != 0f || deltaY != 0f) {
            drawMatrix.postTranslate(deltaX, deltaY)
            rect.offset(deltaX, deltaY)
        }

        val atLeft = rect.width() <= viewW || rect.left >= -1.5f
        val atRight = rect.width() <= viewW || rect.right <= viewW + 1.5f
        return EdgeClampResult(atLeft, atRight)
    }

    private fun animateZoomTo(targetScale: Float, focusX: Float, focusY: Float) {
        if (!hasDrawableSize) return
        val clampedTarget = targetScale.coerceIn(minScale, maxScale)
        val startScale = currentScale
        if (abs(clampedTarget - startScale) < 0.005f) {
            currentScale = clampedTarget
            if (clampedTarget <= 1.005f) {
                drawMatrix.set(baseMatrix)
                imageMatrix = drawMatrix
            }
            return
        }

        zoomAnimator?.cancel()
        var lastScale = startScale
        zoomAnimator = ValueAnimator.ofFloat(startScale, clampedTarget).apply {
            duration = 220L
            interpolator = DecelerateInterpolator(2f)
            addUpdateListener { anim ->
                val nextScale = anim.animatedValue as Float
                val delta = nextScale / lastScale
                lastScale = nextScale
                currentScale = nextScale
                if (clampedTarget <= 1.005f && anim.animatedFraction >= 0.99f) {
                    drawMatrix.set(baseMatrix)
                } else {
                    drawMatrix.postScale(delta, delta, focusX, focusY)
                    clampTranslation()
                }
                imageMatrix = drawMatrix
            }
            start()
        }
    }

    private fun cancelAnimations() {
        zoomAnimator?.cancel()
        zoomAnimator = null
        flingActive = false
        scroller.forceFinished(true)
        removeCallbacks(flingRunnable)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        if (!isEnabled) return false

        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                cancelAnimations()
                downX = event.rawX
                downY = event.rawY
                isVerticalDragging = false
                verticalDragY = 0f
                velocityTracker?.recycle()
                velocityTracker = VelocityTracker.obtain().apply { addMovement(event) }
                if (currentScale > 1.01f) {
                    parent?.requestDisallowInterceptTouchEvent(true)
                }
            }

            MotionEvent.ACTION_POINTER_DOWN -> {
                if (isVerticalDragging) {
                    isVerticalDragging = false
                    verticalDragY = 0f
                    onVerticalDragEnd?.invoke(0f, 0f)
                }
                parent?.requestDisallowInterceptTouchEvent(true)
            }

            MotionEvent.ACTION_MOVE -> {
                velocityTracker?.addMovement(event)
                if (event.pointerCount == 1 && !scaleDetector.isInProgress && currentScale <= 1.01f) {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (!isVerticalDragging && abs(dy) > touchSlop && abs(dy) > abs(dx) * 1.35f) {
                        isVerticalDragging = true
                        parent?.requestDisallowInterceptTouchEvent(true)
                    }
                    if (isVerticalDragging) {
                        verticalDragY = dy
                        val progress = (abs(dy) / (260f * density)).coerceIn(0f, 1f)
                        onVerticalDrag?.invoke(dy, progress)
                        return true
                    }
                }
            }

            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                if (isVerticalDragging) {
                    velocityTracker?.addMovement(event)
                    velocityTracker?.computeCurrentVelocity(1000)
                    val vy = velocityTracker?.yVelocity ?: 0f
                    val finalDy = verticalDragY
                    isVerticalDragging = false
                    verticalDragY = 0f
                    velocityTracker?.recycle()
                    velocityTracker = null
                    parent?.requestDisallowInterceptTouchEvent(false)
                    onVerticalDragEnd?.invoke(finalDy, vy)
                    return true
                }
                velocityTracker?.recycle()
                velocityTracker = null
                if (currentScale <= 1.01f) {
                    parent?.requestDisallowInterceptTouchEvent(false)
                }
            }
        }

        val scaleHandled = scaleDetector.onTouchEvent(event)
        val gestureHandled = gestureDetector.onTouchEvent(event)
        return scaleHandled || gestureHandled || super.onTouchEvent(event)
    }

    override fun onDetachedFromWindow() {
        super.onDetachedFromWindow()
        cancelAnimations()
        velocityTracker?.recycle()
        velocityTracker = null
    }
}
