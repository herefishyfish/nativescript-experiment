package org.nativescript.experiment.media

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Handler
import android.os.Looper
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.TextureView
import android.view.VelocityTracker
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.SeekBar
import android.widget.TextView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.exoplayer.ExoPlayer
import com.bumptech.glide.Glide
import com.bumptech.glide.load.engine.DiskCacheStrategy
import org.json.JSONObject
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Hardware-accelerated native HLS / MP4 video player widget (`"ns/VideoPlayer"`) powered by
 * AndroidX Media3 `ExoPlayer` + `TextureView` + Glide poster crossfade + native UI-thread
 * scrubbing bar and vertical swipe-to-dismiss.
 */
class NsVideoPlayerPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_VIDEO_PLAYER = "ns/VideoPlayer"
        private const val TAG_KEY_CONTROLLER = 0x7F0C0212
    }

    override val pluginName: String = "video-player"

    private class AspectContainer(context: Context) : FrameLayout(context) {
        var aspectRatio: Float = 0f
            set(value) {
                val safe = if (value.isFinite() && value > 0.05f) value else 0f
                if (abs(field - safe) > 0.002f) {
                    field = safe
                    requestLayout()
                }
            }

        override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
            val maxW = MeasureSpec.getSize(widthMeasureSpec)
            val maxH = MeasureSpec.getSize(heightMeasureSpec)
            if (aspectRatio <= 0f || maxW <= 0 || maxH <= 0) {
                super.onMeasure(widthMeasureSpec, heightMeasureSpec)
                return
            }
            val viewRatio = maxW.toFloat() / maxH.toFloat()
            val targetW: Int
            val targetH: Int
            if (aspectRatio > viewRatio) {
                targetW = maxW
                targetH = (maxW / aspectRatio).roundToInt().coerceIn(1, maxH)
            } else {
                targetH = maxH
                targetW = (maxH * aspectRatio).roundToInt().coerceIn(1, maxW)
            }
            super.onMeasure(
                MeasureSpec.makeMeasureSpec(targetW, MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(targetH, MeasureSpec.EXACTLY),
            )
        }
    }

    private class VideoPlayerController(
        val root: FrameLayout,
        private val emitValue: (String, String) -> Unit,
    ) {
        private val ctx: Context = root.context
        private val density: Float = ctx.resources.displayMetrics.density.coerceAtLeast(1f)
        private val touchSlop: Float = ViewConfiguration.get(ctx).scaledTouchSlop.toFloat()
        private val mainHandler = Handler(Looper.getMainLooper())

        private val backdrop = View(ctx)
        private val stage = FrameLayout(ctx)
        private val aspectBox = AspectContainer(ctx)
        private val textureView = TextureView(ctx)
        private val posterView = ImageView(ctx)
        private val spinner = ProgressBar(ctx)
        private val controlsBar = LinearLayout(ctx)
        private val playPauseBtn = TextView(ctx)
        private val timeText = TextView(ctx)
        private val seekBar = SeekBar(ctx)
        private val durationText = TextView(ctx)
        private val muteBtn = TextView(ctx)

        private var player: ExoPlayer? = null
        private var currentSrc: String = ""
        private var currentPoster: String = ""
        private var autoplay: Boolean = true
        private var loop: Boolean = true
        private var muted: Boolean = false
        private var dismissible: Boolean = true
        private var controlsVisible: Boolean = true
        private var firstFrameRendered: Boolean = false
        private var userScrubbing: Boolean = false
        private var dismissing: Boolean = false
        private var destroyed: Boolean = false

        // Vertical swipe-to-dismiss gesture state
        private var downX = 0f
        private var downY = 0f
        private var isVerticalDragging = false
        private var verticalDragY = 0f
        private var velocityTracker: VelocityTracker? = null

        private val progressTick = object : Runnable {
            override fun run() {
                if (destroyed) return
                val p = player ?: return
                val dur = p.duration.coerceAtLeast(0L)
                val pos = p.currentPosition.coerceAtLeast(0L)
                val buf = p.bufferedPosition.coerceAtLeast(0L)
                if (!userScrubbing) {
                    if (dur > 0L) {
                        val maxInt = dur.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
                        if (seekBar.max != maxInt) seekBar.max = maxInt
                        seekBar.progress = pos.coerceIn(0L, dur).toInt()
                        seekBar.secondaryProgress = buf.coerceIn(0L, dur).toInt()
                    }
                    timeText.text = formatTimeMs(pos)
                    durationText.text = formatTimeMs(dur)
                }
                emitValue("progress", "$pos,$dur,$buf")
                if (p.isPlaying) {
                    mainHandler.postDelayed(this, 250L)
                }
            }
        }

        private val playerListener = object : Player.Listener {
            override fun onVideoSizeChanged(videoSize: VideoSize) {
                if (videoSize.width > 0 && videoSize.height > 0) {
                    val ratio = (videoSize.width.toFloat() * videoSize.pixelWidthHeightRatio) /
                        videoSize.height.toFloat()
                    aspectBox.aspectRatio = ratio
                }
            }

            override fun onRenderedFirstFrame() {
                firstFrameRendered = true
                spinner.visibility = View.GONE
                posterView.animate()
                    .alpha(0f)
                    .setDuration(140L)
                    .withEndAction {
                        if (firstFrameRendered) posterView.visibility = View.GONE
                    }
                    .start()
                emitState(null)
            }

            override fun onPlaybackStateChanged(playbackState: Int) {
                val buffering = playbackState == Player.STATE_BUFFERING
                spinner.visibility = if (buffering) View.VISIBLE else View.GONE
                val p = player
                if (p != null && playbackState == Player.STATE_READY) {
                    val dur = p.duration.coerceAtLeast(0L)
                    if (dur > 0L) {
                        seekBar.max = dur.coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
                        durationText.text = formatTimeMs(dur)
                    }
                }
                updatePlayPauseLabel()
                emitState(null)
            }

            override fun onIsPlayingChanged(isPlaying: Boolean) {
                updatePlayPauseLabel()
                mainHandler.removeCallbacks(progressTick)
                if (isPlaying) {
                    mainHandler.post(progressTick)
                }
                emitState(null)
            }

            override fun onPlayerError(error: PlaybackException) {
                spinner.visibility = View.GONE
                emitState(error.localizedMessage ?: "Video playback error")
            }
        }

        private val tapDetector = GestureDetector(
            ctx,
            object : GestureDetector.SimpleOnGestureListener() {
                override fun onDown(e: MotionEvent): Boolean = true

                override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
                    if (destroyed || dismissing) return false
                    setControlsVisible(!controlsVisible, emitEvent = true)
                    return true
                }

                override fun onDoubleTap(e: MotionEvent): Boolean {
                    if (destroyed || dismissing) return false
                    togglePlayPause()
                    return true
                }
            },
        )

        init {
            backdrop.setBackgroundColor(Color.BLACK)
            backdrop.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            stage.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            aspectBox.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
                Gravity.CENTER,
            )

            textureView.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            posterView.scaleType = ImageView.ScaleType.FIT_CENTER
            posterView.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )

            val spinnerSize = (42 * density).roundToInt()
            spinner.isIndeterminate = true
            spinner.indeterminateTintList = ColorStateList.valueOf(Color.WHITE)
            spinner.layoutParams = FrameLayout.LayoutParams(spinnerSize, spinnerSize, Gravity.CENTER)
            spinner.visibility = View.VISIBLE

            aspectBox.addView(textureView)
            aspectBox.addView(posterView)
            stage.addView(aspectBox)
            stage.addView(spinner)

            buildControlsBar()

            root.addView(backdrop)
            root.addView(stage)
            root.addView(controlsBar)

            stage.setOnTouchListener { _, event -> handleStageTouch(event) }

            root.addOnAttachStateChangeListener(object : View.OnAttachStateChangeListener {
                override fun onViewAttachedToWindow(v: View) {}
                override fun onViewDetachedFromWindow(v: View) {
                    player?.pause()
                }
            })
        }

        private fun dp(value: Float): Int = (value * density).roundToInt()

        private fun buildControlsBar() {
            controlsBar.orientation = LinearLayout.HORIZONTAL
            controlsBar.gravity = Gravity.CENTER_VERTICAL
            controlsBar.setPadding(dp(12f), dp(14f), dp(12f), dp(18f))
            controlsBar.background = GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(Color.TRANSPARENT, Color.parseColor("#CC000000")),
            )
            controlsBar.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM,
            )

            fun stylePillButton(btn: TextView, widthDp: Float) {
                btn.setTextColor(Color.WHITE)
                btn.textSize = 14f
                btn.typeface = Typeface.DEFAULT_BOLD
                btn.gravity = Gravity.CENTER
                btn.background = GradientDrawable().apply {
                    setColor(Color.parseColor("#33FFFFFF"))
                    cornerRadius = dp(18f).toFloat()
                }
                btn.layoutParams = LinearLayout.LayoutParams(dp(widthDp), dp(36f))
            }

            stylePillButton(playPauseBtn, 40f)
            playPauseBtn.text = "||"
            playPauseBtn.setOnClickListener { togglePlayPause() }

            timeText.setTextColor(Color.parseColor("#E2E8F0"))
            timeText.textSize = 12f
            timeText.typeface = Typeface.MONOSPACE
            timeText.text = "0:00"
            timeText.layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                leftMargin = dp(10f)
                rightMargin = dp(6f)
            }

            seekBar.max = 1000
            seekBar.progressTintList = ColorStateList.valueOf(Color.parseColor("#0085FF"))
            seekBar.secondaryProgressTintList = ColorStateList.valueOf(Color.parseColor("#66FFFFFF"))
            seekBar.progressBackgroundTintList = ColorStateList.valueOf(Color.parseColor("#33FFFFFF"))
            seekBar.thumbTintList = ColorStateList.valueOf(Color.WHITE)
            seekBar.layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            seekBar.setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
                override fun onProgressChanged(sb: SeekBar?, progress: Int, fromUser: Boolean) {
                    if (fromUser) {
                        timeText.text = formatTimeMs(progress.toLong())
                    }
                }

                override fun onStartTrackingTouch(sb: SeekBar?) {
                    userScrubbing = true
                }

                override fun onStopTrackingTouch(sb: SeekBar?) {
                    userScrubbing = false
                    val pos = sb?.progress?.toLong() ?: return
                    player?.seekTo(pos)
                }
            })

            durationText.setTextColor(Color.parseColor("#CBD5E1"))
            durationText.textSize = 12f
            durationText.typeface = Typeface.MONOSPACE
            durationText.text = "0:00"
            durationText.layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT,
            ).apply {
                leftMargin = dp(6f)
                rightMargin = dp(10f)
            }

            stylePillButton(muteBtn, 52f)
            muteBtn.textSize = 11f
            updateMuteLabel()
            muteBtn.setOnClickListener {
                setMuted(!muted)
                emitState(null)
            }

            controlsBar.addView(playPauseBtn)
            controlsBar.addView(timeText)
            controlsBar.addView(seekBar)
            controlsBar.addView(durationText)
            controlsBar.addView(muteBtn)
        }

        private fun handleStageTouch(event: MotionEvent): Boolean {
            if (destroyed || dismissing) return false
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    isVerticalDragging = false
                    verticalDragY = 0f
                    velocityTracker?.recycle()
                    velocityTracker = VelocityTracker.obtain().apply { addMovement(event) }
                }

                MotionEvent.ACTION_MOVE -> {
                    velocityTracker?.addMovement(event)
                    if (dismissible && event.pointerCount == 1) {
                        val dx = event.rawX - downX
                        val dy = event.rawY - downY
                        if (!isVerticalDragging && abs(dy) > touchSlop && abs(dy) > abs(dx) * 1.35f) {
                            isVerticalDragging = true
                        }
                        if (isVerticalDragging) {
                            verticalDragY = dy
                            val progress = (abs(dy) / (260f * density)).coerceIn(0f, 1f)
                            stage.translationY = dy
                            val scale = 1f - progress * 0.16f
                            stage.scaleX = scale
                            stage.scaleY = scale
                            backdrop.alpha = (1f - progress * 0.85f).coerceIn(0.15f, 1f)
                            controlsBar.alpha = (1f - progress * 2.5f).coerceIn(0f, 1f)
                            emitValue("dragProgress", "%.2f".format(progress))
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

                        val dismissDist = 105f * density
                        val dismissVel = 900f * density
                        if (abs(finalDy) > dismissDist || abs(vy) > dismissVel) {
                            dismissing = true
                            player?.pause()
                            val dir = if (finalDy >= 0f) 1f else -1f
                            val exitY = dir * max(root.height, 1400) * 0.45f
                            stage.animate()
                                .translationY(exitY)
                                .scaleX(0.82f)
                                .scaleY(0.82f)
                                .alpha(0f)
                                .setDuration(160L)
                                .setInterpolator(DecelerateInterpolator())
                                .withEndAction {
                                    if (!destroyed) emitValue("dismiss", "1")
                                }
                                .start()
                            backdrop.animate().alpha(0f).setDuration(160L).start()
                            controlsBar.animate().alpha(0f).setDuration(120L).start()
                        } else {
                            stage.animate()
                                .translationY(0f)
                                .scaleX(1f)
                                .scaleY(1f)
                                .setDuration(190L)
                                .setInterpolator(DecelerateInterpolator(2f))
                                .start()
                            backdrop.animate().alpha(1f).setDuration(190L).start()
                            if (controlsVisible) {
                                controlsBar.animate().alpha(1f).setDuration(190L).start()
                            }
                            emitValue("dragProgress", "0")
                        }
                        return true
                    }
                    velocityTracker?.recycle()
                    velocityTracker = null
                }
            }
            return tapDetector.onTouchEvent(event)
        }

        private fun ensurePlayer(): ExoPlayer {
            player?.let { return it }
            val created = ExoPlayer.Builder(ctx).build().apply {
                repeatMode = if (loop) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
                volume = if (muted) 0f else 1f
                setVideoTextureView(textureView)
                addListener(playerListener)
            }
            player = created
            return created
        }

        private fun togglePlayPause() {
            val p = player ?: return
            if (p.isPlaying) {
                p.pause()
            } else {
                p.play()
            }
            updatePlayPauseLabel()
            emitState(null)
        }

        private fun updatePlayPauseLabel() {
            val playing = player?.isPlaying == true
            playPauseBtn.text = if (playing) "||" else ">"
        }

        private fun updateMuteLabel() {
            muteBtn.text = if (muted) "MUTE" else "SND"
        }

        private fun emitState(error: String?) {
            if (destroyed) return
            val p = player
            val obj = JSONObject()
                .put("playing", p?.isPlaying == true)
                .put("buffering", p?.playbackState == Player.STATE_BUFFERING)
                .put("ready", firstFrameRendered || p?.playbackState == Player.STATE_READY)
                .put("muted", muted)
                .put("durationMs", (p?.duration ?: 0L).coerceAtLeast(0L))
                .put("positionMs", (p?.currentPosition ?: 0L).coerceAtLeast(0L))
            if (!error.isNullOrBlank()) {
                obj.put("error", error)
            }
            emitValue("state", obj.toString())
        }

        private fun formatTimeMs(ms: Long): String {
            val totalSec = (ms / 1000L).coerceAtLeast(0L)
            val mins = totalSec / 60L
            val secs = totalSec % 60L
            return "%d:%02d".format(mins, secs)
        }

        fun setSrc(src: String) {
            val trimmed = src.trim()
            if (trimmed == currentSrc) return
            currentSrc = trimmed
            firstFrameRendered = false
            posterView.alpha = 1f
            posterView.visibility = View.VISIBLE
            if (trimmed.isEmpty()) {
                player?.stop()
                spinner.visibility = View.GONE
                return
            }
            spinner.visibility = View.VISIBLE
            val p = ensurePlayer()
            p.setMediaItem(MediaItem.fromUri(trimmed))
            p.playWhenReady = autoplay
            p.prepare()
        }

        fun setPoster(poster: String) {
            val trimmed = poster.trim()
            if (trimmed == currentPoster) return
            currentPoster = trimmed
            if (trimmed.isEmpty()) {
                posterView.setImageDrawable(null)
                return
            }
            try {
                Glide.with(ctx.applicationContext)
                    .load(trimmed)
                    .diskCacheStrategy(DiskCacheStrategy.ALL)
                    .dontAnimate()
                    .into(posterView)
            } catch (_: Throwable) {
                // Best-effort poster load.
            }
        }

        fun setAspectRatio(ratio: Float) {
            aspectBox.aspectRatio = ratio
        }

        fun setAutoplay(enabled: Boolean) {
            autoplay = enabled
            if (currentSrc.isNotEmpty()) {
                player?.playWhenReady = enabled
            }
        }

        fun setLoop(enabled: Boolean) {
            loop = enabled
            player?.repeatMode = if (enabled) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
        }

        fun setMuted(isMuted: Boolean) {
            muted = isMuted
            player?.volume = if (isMuted) 0f else 1f
            updateMuteLabel()
        }

        fun setPlaying(shouldPlay: Boolean) {
            val p = player ?: return
            if (shouldPlay) p.play() else p.pause()
            updatePlayPauseLabel()
        }

        fun seekTo(ms: Int) {
            player?.seekTo(ms.coerceAtLeast(0).toLong())
        }

        fun setDismissible(enabled: Boolean) {
            dismissible = enabled
        }

        fun setControlsVisible(visible: Boolean, emitEvent: Boolean = false) {
            controlsVisible = visible
            controlsBar.animate().cancel()
            if (visible) {
                controlsBar.visibility = View.VISIBLE
                controlsBar.animate().alpha(1f).setDuration(150L).start()
            } else {
                controlsBar.animate()
                    .alpha(0f)
                    .setDuration(150L)
                    .withEndAction {
                        if (!controlsVisible) controlsBar.visibility = View.GONE
                    }
                    .start()
            }
            if (emitEvent) {
                emitValue("toggleChrome", if (visible) "1" else "0")
            }
        }

        fun destroy() {
            if (destroyed) return
            destroyed = true
            mainHandler.removeCallbacks(progressTick)
            velocityTracker?.recycle()
            velocityTracker = null
            stage.animate().cancel()
            backdrop.animate().cancel()
            posterView.animate().cancel()
            controlsBar.animate().cancel()
            try {
                Glide.with(ctx.applicationContext).clear(posterView)
            } catch (_: Throwable) {
                // Ignore teardown races.
            }
            player?.let { p ->
                p.removeListener(playerListener)
                p.clearVideoTextureView(textureView)
                p.release()
            }
            player = null
        }
    }

    private fun controllerOf(view: View): VideoPlayerController? =
        view.getTag(TAG_KEY_CONTROLLER) as? VideoPlayerController

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_VIDEO_PLAYER) {
            create { ctx, nodeId, _ ->
                val root = FrameLayout(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                }
                val ctrl = VideoPlayerController(root) { eventName, value ->
                    emitValueEvent(nodeId, eventName, value)
                }
                root.setTag(TAG_KEY_CONTROLLER, ctrl)
                root
            }

            onStrProp("src") { view, value ->
                controllerOf(view)?.setSrc(value)
            }

            onStrProp("poster") { view, value ->
                controllerOf(view)?.setPoster(value)
            }

            onF32Prop("aspectRatio") { view, value ->
                controllerOf(view)?.setAspectRatio(value)
            }

            onBoolProp("autoplay") { view, value ->
                controllerOf(view)?.setAutoplay(value)
            }

            onBoolProp("loop") { view, value ->
                controllerOf(view)?.setLoop(value)
            }

            onBoolProp("muted") { view, value ->
                controllerOf(view)?.setMuted(value)
            }

            onBoolProp("playing") { view, value ->
                controllerOf(view)?.setPlaying(value)
            }

            onI32Prop("seekMs") { view, value ->
                controllerOf(view)?.seekTo(value)
            }

            onBoolProp("dismissible") { view, value ->
                controllerOf(view)?.setDismissible(value)
            }

            onBoolProp("controlsVisible") { view, value ->
                controllerOf(view)?.setControlsVisible(value, emitEvent = false)
            }

            onDestroy { view ->
                controllerOf(view)?.destroy()
                view.setTag(TAG_KEY_CONTROLLER, null)
            }
        }
    }
}
