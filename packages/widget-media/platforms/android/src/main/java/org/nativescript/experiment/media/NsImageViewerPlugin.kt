package org.nativescript.experiment.media

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.Drawable
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.DecelerateInterpolator
import android.widget.FrameLayout
import android.widget.ProgressBar
import androidx.recyclerview.widget.RecyclerView
import androidx.viewpager2.widget.ViewPager2
import com.bumptech.glide.Glide
import com.bumptech.glide.load.DataSource
import com.bumptech.glide.load.engine.DiskCacheStrategy
import com.bumptech.glide.load.engine.GlideException
import com.bumptech.glide.request.RequestListener
import com.bumptech.glide.request.target.Target
import org.json.JSONArray
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * Full-screen native image gallery widget (`"ns/ImageViewer"`) powered by `ViewPager2`,
 * [NsZoomableImageView], and Glide thumbnail-to-fullsize progressive loading.
 *
 * Runs pinch-to-zoom, double-tap zoom, fling pan, horizontal page swiping, and vertical
 * swipe-to-dismiss 100% on the Android UI thread.
 */
class NsImageViewerPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_IMAGE_VIEWER = "ns/ImageViewer"
        private const val TAG_KEY_CONTROLLER = 0x7F0C0211
    }

    override val pluginName: String = "image-viewer"

    private data class GalleryItem(
        val fullsize: String,
        val thumb: String,
    )

    private class ImagePageHolder(
        val container: FrameLayout,
        val imageView: NsZoomableImageView,
        val spinner: ProgressBar,
    ) : RecyclerView.ViewHolder(container)

    private class ImageViewerController(
        val root: FrameLayout,
        private val emitValue: (String, String) -> Unit,
    ) {
        private val ctx: Context = root.context
        private val density: Float = ctx.resources.displayMetrics.density.coerceAtLeast(1f)
        private val backdrop = View(ctx)
        private val pager = ViewPager2(ctx)
        private var items: List<GalleryItem> = emptyList()
        private var pendingInitialIndex: Int = 0
        private var hasAppliedInitialIndex = false
        private var baseBgColor: Int = Color.BLACK
        private var chromeVisible: Boolean = true
        private var dismissing: Boolean = false
        private var destroyed: Boolean = false

        private val adapter = object : RecyclerView.Adapter<ImagePageHolder>() {
            override fun getItemCount(): Int = items.size

            override fun onCreateViewHolder(parent: ViewGroup, viewType: Int): ImagePageHolder {
                val frame = FrameLayout(parent.context).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                }
                val img = NsZoomableImageView(parent.context).apply {
                    layoutParams = FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT,
                    )
                }
                val spinnerSize = (36 * density).roundToInt()
                val spinner = ProgressBar(parent.context).apply {
                    isIndeterminate = true
                    indeterminateTintList = ColorStateList.valueOf(Color.WHITE)
                    layoutParams = FrameLayout.LayoutParams(spinnerSize, spinnerSize, Gravity.CENTER)
                    visibility = View.GONE
                }
                frame.addView(img)
                frame.addView(spinner)

                img.onSingleTap = {
                    if (!destroyed && !dismissing) {
                        chromeVisible = !chromeVisible
                        emitValue("toggleChrome", if (chromeVisible) "1" else "0")
                    }
                }
                img.onVerticalDrag = { offsetY, progress ->
                    if (!destroyed && !dismissing) {
                        pager.translationY = offsetY
                        val scale = 1f - progress * 0.16f
                        pager.scaleX = scale
                        pager.scaleY = scale
                        backdrop.alpha = (1f - progress * 0.85f).coerceIn(0.15f, 1f)
                        emitValue("dragProgress", "%.2f".format(progress))
                    }
                }
                img.onVerticalDragEnd = { offsetY, velocityY ->
                    if (!destroyed && !dismissing) {
                        val dismissDist = 105f * density
                        val dismissVel = 900f * density
                        if (abs(offsetY) > dismissDist || abs(velocityY) > dismissVel) {
                            dismissing = true
                            val dir = if (offsetY >= 0f) 1f else -1f
                            val exitY = dir * (root.height.takeIf { it > 0 } ?: 1600).toFloat() * 0.45f
                            pager.animate()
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
                            backdrop.animate()
                                .alpha(0f)
                                .setDuration(160L)
                                .start()
                        } else {
                            pager.animate()
                                .translationY(0f)
                                .scaleX(1f)
                                .scaleY(1f)
                                .setDuration(190L)
                                .setInterpolator(DecelerateInterpolator(2f))
                                .start()
                            backdrop.animate()
                                .alpha(1f)
                                .setDuration(190L)
                                .start()
                            emitValue("dragProgress", "0")
                        }
                    }
                }

                return ImagePageHolder(frame, img, spinner)
            }

            override fun onBindViewHolder(holder: ImagePageHolder, position: Int) {
                val item = items[position]
                holder.imageView.resetZoom()
                holder.spinner.visibility = View.VISIBLE

                val appCtx = ctx.applicationContext
                val url = item.fullsize.ifBlank { item.thumb }
                if (url.isBlank()) {
                    holder.spinner.visibility = View.GONE
                    holder.imageView.setImageDrawable(null)
                    return
                }

                try {
                    val manager = Glide.with(appCtx)
                    var req = manager
                        .load(url)
                        .diskCacheStrategy(DiskCacheStrategy.ALL)
                        .dontAnimate()

                    if (item.thumb.isNotBlank() && item.thumb != url) {
                        val thumbReq = manager
                            .load(item.thumb)
                            .diskCacheStrategy(DiskCacheStrategy.ALL)
                            .dontAnimate()
                            .listener(object : RequestListener<Drawable> {
                                override fun onLoadFailed(
                                    e: GlideException?,
                                    model: Any?,
                                    target: Target<Drawable>,
                                    isFirstResource: Boolean,
                                ): Boolean = false

                                override fun onResourceReady(
                                    resource: Drawable,
                                    model: Any,
                                    target: Target<Drawable>?,
                                    dataSource: DataSource,
                                    isFirstResource: Boolean,
                                ): Boolean {
                                    holder.spinner.visibility = View.GONE
                                    return false
                                }
                            })
                        req = req.thumbnail(thumbReq)
                    }

                    req.listener(object : RequestListener<Drawable> {
                        override fun onLoadFailed(
                            e: GlideException?,
                            model: Any?,
                            target: Target<Drawable>,
                            isFirstResource: Boolean,
                        ): Boolean {
                            holder.spinner.visibility = View.GONE
                            return false
                        }

                        override fun onResourceReady(
                            resource: Drawable,
                            model: Any,
                            target: Target<Drawable>?,
                            dataSource: DataSource,
                            isFirstResource: Boolean,
                        ): Boolean {
                            holder.spinner.visibility = View.GONE
                            return false
                        }
                    }).into(holder.imageView)
                } catch (_: Throwable) {
                    holder.spinner.visibility = View.GONE
                }
            }

            override fun onViewRecycled(holder: ImagePageHolder) {
                super.onViewRecycled(holder)
                try {
                    Glide.with(ctx.applicationContext).clear(holder.imageView)
                } catch (_: Throwable) {
                    // Ignore teardown races.
                }
                holder.imageView.resetZoom()
            }
        }

        private val pageCallback = object : ViewPager2.OnPageChangeCallback() {
            override fun onPageSelected(position: Int) {
                if (!destroyed) {
                    emitValue("pageChange", position.toString())
                }
            }
        }

        init {
            backdrop.setBackgroundColor(baseBgColor)
            backdrop.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            pager.layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT,
            )
            pager.orientation = ViewPager2.ORIENTATION_HORIZONTAL
            pager.offscreenPageLimit = 1
            pager.adapter = adapter
            pager.registerOnPageChangeCallback(pageCallback)

            root.addView(backdrop)
            root.addView(pager)
        }

        fun setBackgroundColor(argb: Int) {
            baseBgColor = argb
            backdrop.setBackgroundColor(argb)
        }

        fun setImagesJson(json: String) {
            val parsed = ArrayList<GalleryItem>()
            try {
                val arr = JSONArray(json)
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    val full = obj.optString("fullsize", "").trim()
                    val thumb = obj.optString("thumb", "").trim()
                    if (full.isNotEmpty() || thumb.isNotEmpty()) {
                        parsed.add(GalleryItem(fullsize = full.ifEmpty { thumb }, thumb = thumb))
                    }
                }
            } catch (_: Throwable) {
                // Ignore malformed JSON.
            }
            items = parsed
            adapter.notifyDataSetChanged()
            if (items.isNotEmpty()) {
                val clamped = pendingInitialIndex.coerceIn(0, items.lastIndex)
                pager.setCurrentItem(clamped, false)
                hasAppliedInitialIndex = true
            }
        }

        fun setIndex(index: Int) {
            pendingInitialIndex = index.coerceAtLeast(0)
            if (items.isNotEmpty()) {
                val clamped = pendingInitialIndex.coerceIn(0, items.lastIndex)
                if (pager.currentItem != clamped) {
                    pager.setCurrentItem(clamped, hasAppliedInitialIndex)
                }
                hasAppliedInitialIndex = true
            }
        }

        fun destroy() {
            if (destroyed) return
            destroyed = true
            pager.unregisterOnPageChangeCallback(pageCallback)
            pager.animate().cancel()
            backdrop.animate().cancel()
            pager.adapter = null
        }
    }

    private fun controllerOf(view: View): ImageViewerController? =
        view.getTag(TAG_KEY_CONTROLLER) as? ImageViewerController

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_IMAGE_VIEWER) {
            create { ctx, nodeId, _ ->
                val root = FrameLayout(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                }
                val ctrl = ImageViewerController(root) { eventName, value ->
                    emitValueEvent(nodeId, eventName, value)
                }
                root.setTag(TAG_KEY_CONTROLLER, ctrl)
                root
            }

            onStrProp("imagesJson") { view, value ->
                controllerOf(view)?.setImagesJson(value)
            }

            onI32Prop("initialIndex") { view, value ->
                controllerOf(view)?.setIndex(value)
            }

            onColorProp("backgroundColor") { view, argb ->
                controllerOf(view)?.setBackgroundColor(argb)
            }

            onDestroy { view ->
                controllerOf(view)?.destroy()
                view.setTag(TAG_KEY_CONTROLLER, null)
            }
        }
    }
}
