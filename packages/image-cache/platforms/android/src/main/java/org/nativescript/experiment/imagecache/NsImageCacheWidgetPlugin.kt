package org.nativescript.experiment.imagecache

import android.graphics.Outline
import android.graphics.PorterDuff
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import android.widget.ImageView
import org.json.JSONObject
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Dynamic widget plugin registering `"ns/ImageCacheIt"` via Wave 12's `NsWidgetPlugin` SPI.
 *
 * Mirrors `@triniwiz/nativescript-image-cache-it` props (`src`, `placeHolder`, `errorHolder`,
 * `fallback`, `stretch`, `transition`, `decodeWidth`, `decodeHeight`, `tintColor`,
 * `borderRadius`, `backgroundColor`) and emits `"loadStart"`, `"loadEnd"`, and `"loadError"`
 * events back to JS.
 */
class NsImageCacheWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_IMAGE_CACHE_IT = "ns/ImageCacheIt"
        private const val TAG_KEY_STATE = 0x7F0C01A7
    }

    override val pluginName: String = "image-cache"

    private class CachedImageState(
        val nodeId: Int,
        val density: Float,
        val emitValue: (String, String) -> Unit,
    ) {
        var src: String = ""
        var placeHolder: String? = null
        var errorHolder: String? = null
        var fallback: String? = null
        var transition: String = NsImageCacheBridge.defaultTransition
        var decodeWidthDp: Int = 0
        var decodeHeightDp: Int = 0
        var borderRadiusPx: Float = 0f
        var reloadPosted: Boolean = false
        var destroyed: Boolean = false
    }

    private fun stateOf(view: View): CachedImageState? = view.getTag(TAG_KEY_STATE) as? CachedImageState

    private fun scheduleLoad(img: ImageView) {
        val state = stateOf(img) ?: return
        if (state.destroyed) return
        if (state.src.isBlank()) {
            state.reloadPosted = false
            NsImageCacheBridge.loadIntoView(
                view = img,
                src = "",
                hintWidthPx = 0,
                hintHeightPx = 0,
                placeHolder = state.placeHolder,
                errorHolder = state.errorHolder,
                fallback = state.fallback,
                transition = state.transition,
                onStart = null,
                onSuccess = null,
                onError = null,
            )
            return
        }
        if (state.reloadPosted) return
        state.reloadPosted = true
        img.post {
            state.reloadPosted = false
            if (state.destroyed) return@post
            val wPx = if (state.decodeWidthDp > 0) (state.decodeWidthDp * state.density).roundToInt() else 0
            val hPx = if (state.decodeHeightDp > 0) (state.decodeHeightDp * state.density).roundToInt() else 0
            val currentSrc = state.src
            NsImageCacheBridge.loadIntoView(
                view = img,
                src = currentSrc,
                hintWidthPx = wPx,
                hintHeightPx = hPx,
                placeHolder = state.placeHolder,
                errorHolder = state.errorHolder,
                fallback = state.fallback,
                transition = state.transition,
                onStart = {
                    if (!state.destroyed) {
                        state.emitValue("loadStart", JSONObject().put("src", currentSrc).toString())
                    }
                },
                onSuccess = { source ->
                    if (!state.destroyed) {
                        state.emitValue(
                            "loadEnd",
                            JSONObject().put("src", currentSrc).put("source", source).toString(),
                        )
                    }
                },
                onError = { message ->
                    if (!state.destroyed) {
                        state.emitValue(
                            "loadError",
                            JSONObject().put("src", currentSrc).put("error", message).toString(),
                        )
                    }
                },
            )
        }
    }

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_IMAGE_CACHE_IT) {
            create { ctx, nodeId, _ ->
                val img = ImageView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    scaleType = ImageView.ScaleType.CENTER_CROP
                }
                val state = CachedImageState(
                    nodeId = nodeId,
                    density = density,
                    emitValue = { eventName, value ->
                        emitValueEvent(nodeId, eventName, value)
                    },
                )
                img.setTag(TAG_KEY_STATE, state)
                img
            }

            onStrProp("src") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                val state = stateOf(img) ?: return@onStrProp
                if (state.src != value) {
                    state.src = value
                    scheduleLoad(img)
                }
            }

            onStrProp("placeHolder") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                val state = stateOf(img) ?: return@onStrProp
                state.placeHolder = value.ifBlank { null }
                scheduleLoad(img)
            }

            onStrProp("errorHolder") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                val state = stateOf(img) ?: return@onStrProp
                state.errorHolder = value.ifBlank { null }
                if (state.src.isNotBlank()) scheduleLoad(img)
            }

            onStrProp("fallback") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                val state = stateOf(img) ?: return@onStrProp
                state.fallback = value.ifBlank { null }
                scheduleLoad(img)
            }

            onStrProp("stretch") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                img.scaleType = when (value.trim().lowercase(Locale.US)) {
                    "aspectfit", "fitcenter", "contain" -> ImageView.ScaleType.FIT_CENTER
                    "fill", "fitxy" -> ImageView.ScaleType.FIT_XY
                    "none", "center" -> ImageView.ScaleType.CENTER
                    else -> ImageView.ScaleType.CENTER_CROP
                }
            }

            onStrProp("transition") { view, value ->
                val img = view as? ImageView ?: return@onStrProp
                val state = stateOf(img) ?: return@onStrProp
                state.transition = if (value.trim().equals("fade", ignoreCase = true)) "fade" else "none"
            }

            onI32Prop("decodeWidth") { view, value ->
                val img = view as? ImageView ?: return@onI32Prop
                val state = stateOf(img) ?: return@onI32Prop
                val next = value.coerceAtLeast(0)
                if (state.decodeWidthDp != next) {
                    state.decodeWidthDp = next
                    if (state.src.isNotBlank()) scheduleLoad(img)
                }
            }

            onI32Prop("decodeHeight") { view, value ->
                val img = view as? ImageView ?: return@onI32Prop
                val state = stateOf(img) ?: return@onI32Prop
                val next = value.coerceAtLeast(0)
                if (state.decodeHeightDp != next) {
                    state.decodeHeightDp = next
                    if (state.src.isNotBlank()) scheduleLoad(img)
                }
            }

            onColorProp("tintColor") { view, argb ->
                val img = view as? ImageView ?: return@onColorProp
                if (argb == 0) {
                    img.clearColorFilter()
                } else {
                    img.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                }
            }

            onColorProp("backgroundColor") { view, argb ->
                view.setBackgroundColor(argb)
            }

            onF32Prop("borderRadius") { view, radiusDp ->
                val img = view as? ImageView ?: return@onF32Prop
                val state = stateOf(img) ?: return@onF32Prop
                val rPx = (radiusDp.coerceAtLeast(0f) * state.density)
                state.borderRadiusPx = rPx
                if (rPx > 0f) {
                    img.clipToOutline = true
                    img.outlineProvider = object : ViewOutlineProvider() {
                        override fun getOutline(v: View, outline: Outline) {
                            outline.setRoundRect(0, 0, v.width, v.height, rPx)
                        }
                    }
                    img.invalidateOutline()
                } else {
                    img.clipToOutline = false
                    img.outlineProvider = ViewOutlineProvider.BACKGROUND
                }
            }

            onDestroy { view ->
                val img = view as? ImageView ?: return@onDestroy
                stateOf(img)?.destroyed = true
                NsImageCacheBridge.cancelView(img)
                img.setTag(TAG_KEY_STATE, null)
            }
        }
    }
}
