package org.nativescript.experiment.collectionview

import android.graphics.Rect
import android.view.View
import android.view.ViewGroup
import android.view.ViewOutlineProvider
import androidx.recyclerview.widget.RecyclerView
import androidx.recyclerview.widget.SimpleItemAnimator
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry

/**
 * Standalone, zero-opcode NativeScript Android widget plugin registering `"ns/CollectionView"`
 * via Wave 12's Dynamic Wire Registry (`NsWidgetPlugin` SPI).
 *
 * Auto-discovered via `META-INF/services/org.nativescript.experiment.NsWidgetPlugin` ONLY when
 * an app installs `@ns-experiment/widget-collection-view` — 0 bytes and 0 RecyclerView dependency
 * when unused, with zero hardcoded references to `NsStandardBackend` or `NsMasonBackend`.
 */
class NsCollectionViewPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_COLLECTION_VIEW = "ns/CollectionView"

        // Positive app-namespace view tag key (>= 0x02000000) for per-RecyclerView controller state
        private const val TAG_KEY_CONTROLLER = 0x7F0C011E
    }

    override val pluginName: String = "collection-view"

    private fun controllerOf(view: View): NsCollectionViewController? {
        return view.getTag(TAG_KEY_CONTROLLER) as? NsCollectionViewController
    }

    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_COLLECTION_VIEW) {
            create { ctx, nodeId, _ ->
                val rv = RecyclerView(ctx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    clipChildren = true
                    clipToPadding = false
                    outlineProvider = ViewOutlineProvider.BOUNDS
                    clipToOutline = true
                    val boundsRect = Rect()
                    addOnLayoutChangeListener { v, left, top, right, bottom, _, _, _, _ ->
                        val w = (right - left).coerceAtLeast(0)
                        val h = (bottom - top).coerceAtLeast(0)
                        if (boundsRect.right != w || boundsRect.bottom != h || v.clipBounds == null) {
                            boundsRect.set(0, 0, w, h)
                            v.clipBounds = boundsRect
                        }
                    }
                    setItemViewCacheSize(8)
                    (itemAnimator as? SimpleItemAnimator)?.supportsChangeAnimations = false
                }
                val ctrl = NsCollectionViewController(
                    recyclerView = rv,
                    nodeId = nodeId,
                    emitValueEvent = { eventName, value ->
                        emitValueEvent(nodeId, eventName, value)
                    },
                    resolveNodeView = { targetId ->
                        resolveNodeView(targetId)
                    },
                )
                rv.setTag(TAG_KEY_CONTROLLER, ctrl)
                rv
            }

            onStrProp("templatesJson") { view, value ->
                controllerOf(view)?.setTemplatesJson(value)
            }

            onStrProp("itemsJson") { view, value ->
                controllerOf(view)?.setItemsJson(value)
            }

            onStrProp("patchItemsJson") { view, value ->
                controllerOf(view)?.applyPatchesJson(value)
            }

            onStrProp("templateKeyField") { view, value ->
                controllerOf(view)?.setTemplateKeyField(value)
            }

            onI32Prop("orientation") { view, value ->
                controllerOf(view)?.setOrientation(value)
            }

            onI32Prop("spanCount") { view, value ->
                controllerOf(view)?.setSpanCount(value)
            }

            onF32Prop("colWidth") { view, value ->
                controllerOf(view)?.setColWidthDp(value)
            }

            onF32Prop("rowHeight") { view, value ->
                controllerOf(view)?.setRowHeightDp(value)
            }

            onF32Prop("itemSpacing") { view, value ->
                controllerOf(view)?.setItemSpacingDp(value)
            }

            onI32Prop("loadMoreThreshold") { view, value ->
                controllerOf(view)?.setLoadMoreThreshold(value)
            }

            onBoolProp("scrollEventsEnabled") { view, enabled ->
                controllerOf(view)?.setScrollEventsEnabled(enabled)
            }

            onI32Prop("scrollThrottleMs") { view, value ->
                controllerOf(view)?.setScrollThrottleMs(value)
            }

            onI32PairProp("scrollToIndex") { view, index, animated ->
                controllerOf(view)?.scrollToIndex(index, animated != 0)
            }

            onColorProp("backgroundColor") { view, argb ->
                view.setBackgroundColor(argb)
            }

            onI32Prop("recyclePoolSize") { view, value ->
                controllerOf(view)?.setRecyclePoolSize(value)
            }

            onF32Prop("contentInsetTop") { view, value ->
                controllerOf(view)?.setContentInsetTopDp(value)
            }

            onF32Prop("contentInsetBottom") { view, value ->
                controllerOf(view)?.setContentInsetBottomDp(value)
            }

            onStrProp("scrollLinkedJson") { view, value ->
                controllerOf(view)?.setScrollLinkedJson(value)
            }

            onDestroy { view: View ->
                controllerOf(view)?.destroy()
                view.setTag(TAG_KEY_CONTROLLER, null)
            }
        }
    }
}
