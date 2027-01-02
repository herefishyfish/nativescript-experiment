package org.nativescript.experiment.collectionview

import android.graphics.PorterDuff
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import org.nativescript.experiment.NsHttpHelper
import org.nativescript.experiment.NsImageHelper
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.CompiledViewHolder
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.SlotKind
import org.nativescript.experiment.collectionview.NsCollectionViewTemplates.TAG_KEY_BOUND_IMAGE_URL
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Hot-path zero-JNI ViewHolder binder, recycler, and image-load lifecycle helper for
 * [NsCollectionViewTemplates] (runs at 90Hz/120Hz fling scrolling).
 */
internal object NsCollectionViewTemplatesBinder {
    fun bindViewHolder(holder: CompiledViewHolder, item: Map<String, Any?>) {
        val slots = holder.slots
        for (i in slots.indices) {
            val slot = slots[i]
            val raw = resolveField(item, slot.key, slot.keyPath)
            when (slot.kind) {
                SlotKind.TEXT -> {
                    val tv = slot.view as TextView
                    val str = rawToString(raw, slot.defaultText)
                    if (tv.text != str) {
                        tv.text = str
                    }
                }

                SlotKind.TEXT_COLOR -> {
                    val tv = slot.view as TextView
                    val argb = NsCollectionViewTemplatesParser.parseColorFast(raw)
                        ?: if (slot.hasDefaultColor) slot.defaultColor else null
                    if (argb != null) {
                        tv.setTextColor(argb)
                    }
                }

                SlotKind.IMAGE -> {
                    val img = slot.view as ImageView
                    val url = rawToString(raw, slot.defaultText)
                    val prev = img.getTag(TAG_KEY_BOUND_IMAGE_URL) as? String
                    if (url.isEmpty()) {
                        if (prev != null) {
                            NsHttpHelper.cancelImageLoad(img)
                            img.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
                            img.setImageDrawable(null)
                        }
                    } else if (url != prev) {
                        loadImageUrl(img, url, slot.hintWidthPx, slot.hintHeightPx)
                    }
                }

                SlotKind.IMAGE_TINT -> {
                    val img = slot.view as ImageView
                    val argb = NsCollectionViewTemplatesParser.parseColorFast(raw)
                    if (argb != null) {
                        img.setColorFilter(argb, PorterDuff.Mode.SRC_IN)
                    } else if (slot.hasDefaultColor) {
                        img.setColorFilter(slot.defaultColor, PorterDuff.Mode.SRC_IN)
                    } else {
                        img.clearColorFilter()
                    }
                }

                SlotKind.BADGE_TEXT -> {
                    val tv = slot.view as TextView
                    val str = rawToString(raw, slot.defaultText)
                    if (slot.hideWhenEmpty) {
                        if (str.isEmpty()) {
                            if (tv.visibility != View.GONE) tv.visibility = View.GONE
                            continue
                        } else if (tv.visibility != View.VISIBLE) {
                            tv.visibility = View.VISIBLE
                        }
                    }
                    if (tv.text != str) {
                        tv.text = str
                    }
                }

                SlotKind.BADGE_BG, SlotKind.VIEW_BG -> {
                    val argb = NsCollectionViewTemplatesParser.parseColorFast(raw)
                        ?: if (slot.hasDefaultColor) slot.defaultColor else null
                    if (argb != null) {
                        val bg = slot.bgDrawable
                        if (bg != null) {
                            bg.setColor(argb)
                        } else {
                            slot.view.setBackgroundColor(argb)
                        }
                    }
                }

                SlotKind.VIEW_VISIBLE -> {
                    val targetVis = resolveVisibility(raw)
                    if (slot.view.visibility != targetVis) {
                        slot.view.visibility = targetVis
                    }
                }

                SlotKind.VIEW_OPACITY -> {
                    val alpha = when (raw) {
                        is Number -> raw.toFloat().coerceIn(0f, 1f)
                        is String -> raw.toFloatOrNull()?.coerceIn(0f, 1f) ?: 1f
                        else -> 1f
                    }
                    if (slot.view.alpha != alpha) {
                        slot.view.alpha = alpha
                    }
                }

                SlotKind.PAD_LEFT -> {
                    val density = slot.hintHeightPx / 100f
                    val padDp = when (raw) {
                        is Number -> raw.toFloat()
                        is String -> raw.toFloatOrNull() ?: Float.NaN
                        else -> Float.NaN
                    }
                    val padLPx = if (padDp.isFinite() && padDp >= 0f) {
                        (padDp * density).roundToInt()
                    } else {
                        slot.hintWidthPx
                    }
                    val v = slot.view
                    if (v.paddingLeft != padLPx) {
                        v.setPadding(padLPx, v.paddingTop, v.paddingRight, v.paddingBottom)
                    }
                }
            }
        }
    }

    fun recycleViewHolder(holder: CompiledViewHolder) {
        val imgs = holder.imageViews
        for (i in imgs.indices) {
            val img = imgs[i]
            NsHttpHelper.cancelImageLoad(img)
            img.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
            img.setImageDrawable(null)
        }
    }

    /** Recursively cancels any pending `NsHttpHelper` image loads under [view] on destroy. */
    fun cancelAllImageLoadsInSubtree(view: View) {
        if (view is ImageView) {
            NsHttpHelper.cancelImageLoad(view)
            view.setTag(TAG_KEY_BOUND_IMAGE_URL, null)
            return
        }
        if (view is ViewGroup) {
            for (i in 0 until view.childCount) {
                cancelAllImageLoadsInSubtree(view.getChildAt(i))
            }
        }
    }

    internal fun loadImageUrl(img: ImageView, url: String, hintW: Int, hintH: Int) {
        img.setTag(TAG_KEY_BOUND_IMAGE_URL, url)
        if (url.startsWith("res://")) {
            if (!NsImageHelper.loadResourceInto(img, url)) {
                img.setImageDrawable(null)
            }
        } else {
            NsHttpHelper.loadImageInto(img, url, hintW, hintH)
        }
    }

    @Suppress("UNCHECKED_CAST")
    private fun resolveField(item: Map<String, Any?>, key: String, keyPath: Array<String>?): Any? {
        if (keyPath == null) return item[key]
        var cur: Any? = item
        for (i in keyPath.indices) {
            val map = cur as? Map<String, Any?> ?: return null
            cur = map[keyPath[i]]
            if (cur == null) return null
        }
        return cur
    }

    private fun rawToString(raw: Any?, fallback: String): String = when (raw) {
        null -> fallback
        is String -> raw
        else -> raw.toString()
    }

    private fun resolveVisibility(raw: Any?): Int = when (raw) {
        null -> View.GONE
        is Boolean -> if (raw) View.VISIBLE else View.GONE
        is Number -> if (raw.toDouble() != 0.0) View.VISIBLE else View.GONE
        is String -> when (raw.trim().lowercase(Locale.US)) {
            "", "false", "0", "gone", "collapse", "collapsed", "none" -> View.GONE
            "invisible", "hidden" -> View.INVISIBLE
            else -> View.VISIBLE
        }
        else -> View.VISIBLE
    }
}
