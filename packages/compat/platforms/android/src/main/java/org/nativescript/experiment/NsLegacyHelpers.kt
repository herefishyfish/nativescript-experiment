package org.nativescript.experiment

import android.content.Context
import android.view.View
import android.view.ViewGroup

interface NsListViewAdapterDelegate {
    fun getCount(): Int
    fun getItemId(position: Int): Long
    fun getViewTypeCount(): Int
    fun getItemViewType(position: Int): Int
    fun getView(position: Int, convertView: View?, parent: ViewGroup): View
}

/**
 * Standard Android `BaseAdapter` delegating row virtualization & view recycling
 * to `ListView` in `@ns-experiment/compat`.
 */
class NsListViewAdapter(
    private val delegate: NsListViewAdapterDelegate,
) : android.widget.BaseAdapter() {
    /**
     * When `false` (default), `getItemId(position)` returns `position.toLong()` directly in Kotlin,
     * eliminating 1 JNI crossing + `long` boxing per ListView row. Set to `true` only if JS overrides
     * custom stable item IDs.
     */
    var hasCustomItemId: Boolean = false

    override fun getCount(): Int = delegate.getCount().coerceAtLeast(0)
    override fun getItem(position: Int): Any = position
    override fun getItemId(position: Int): Long =
        if (hasCustomItemId) delegate.getItemId(position) else position.toLong()
    override fun hasStableIds(): Boolean = true
    override fun getViewTypeCount(): Int = delegate.getViewTypeCount().coerceAtLeast(1)
    override fun getItemViewType(position: Int): Int {
        val maxTypes = getViewTypeCount()
        val raw = delegate.getItemViewType(position)
        return if (raw in 0 until maxTypes) raw else 0
    }
    override fun getView(position: Int, convertView: View?, parent: ViewGroup): View =
        delegate.getView(position, convertView, parent)
}

/**
 * Pure-Kotlin vertical `ScrollView` extending standard `android.widget.ScrollView`
 * that honors explicit child `layoutParams.height >= 0` during `measureChild` /
 * `measureChildWithMargins` (standard Android `ScrollView` forces `UNSPECIFIED`,
 * causing `Button`/`TextView` children to ignore explicit heights).
 */
class NsVerticalScrollView(context: Context) : android.widget.ScrollView(context) {
    override fun measureChild(child: View, parentWidthMeasureSpec: Int, parentHeightMeasureSpec: Int) {
        val lp = child.layoutParams
        val childWSpec = getChildMeasureSpec(parentWidthMeasureSpec, paddingLeft + paddingRight, lp.width)
        val childHSpec = if (lp.height >= 0) {
            MeasureSpec.makeMeasureSpec(lp.height, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        child.measure(childWSpec, childHSpec)
    }

    override fun measureChildWithMargins(
        child: View,
        parentWidthMeasureSpec: Int,
        widthUsed: Int,
        parentHeightMeasureSpec: Int,
        heightUsed: Int,
    ) {
        val lp = child.layoutParams as MarginLayoutParams
        val childWSpec = getChildMeasureSpec(
            parentWidthMeasureSpec,
            paddingLeft + paddingRight + lp.leftMargin + lp.rightMargin + widthUsed,
            lp.width,
        )
        val childHSpec = if (lp.height >= 0) {
            MeasureSpec.makeMeasureSpec(lp.height, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        child.measure(childWSpec, childHSpec)
    }
}

/**
 * Pure-Kotlin horizontal `ScrollView` extending standard `android.widget.HorizontalScrollView`
 * that honors explicit child `layoutParams.width >= 0` during `measureChild` /
 * `measureChildWithMargins`.
 */
class NsHorizontalScrollView(context: Context) : android.widget.HorizontalScrollView(context) {
    override fun measureChild(child: View, parentWidthMeasureSpec: Int, parentHeightMeasureSpec: Int) {
        val lp = child.layoutParams
        val childWSpec = if (lp.width >= 0) {
            MeasureSpec.makeMeasureSpec(lp.width, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        val childHSpec = getChildMeasureSpec(parentHeightMeasureSpec, paddingTop + paddingBottom, lp.height)
        child.measure(childWSpec, childHSpec)
    }

    override fun measureChildWithMargins(
        child: View,
        parentWidthMeasureSpec: Int,
        widthUsed: Int,
        parentHeightMeasureSpec: Int,
        heightUsed: Int,
    ) {
        val lp = child.layoutParams as MarginLayoutParams
        val childWSpec = if (lp.width >= 0) {
            MeasureSpec.makeMeasureSpec(lp.width, MeasureSpec.EXACTLY)
        } else {
            MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED)
        }
        val childHSpec = getChildMeasureSpec(
            parentHeightMeasureSpec,
            paddingTop + paddingBottom + lp.topMargin + lp.bottomMargin + heightUsed,
            lp.height,
        )
        child.measure(childWSpec, childHSpec)
    }
}

/**
 * `TabView` content container that populates its active tab child during `onMeasure`
 * (matching `androidx.viewpager.widget.ViewPager.populate()` semantics so `getChildCount() > 0`
 * reflects an actually measured/laid-out tab view tree).
 */
class NsTabViewPager(context: Context) : NsContentView(context) {
    private var pendingContent: View? = null
    private var hasPendingContent: Boolean = false

    fun setTabContent(child: View?) {
        if (child == null) {
            pendingContent = null
            hasPendingContent = false
            removeAllViews()
            return
        }
        if (childCount == 1 && getChildAt(0) === child && !hasPendingContent) {
            return
        }
        pendingContent = child
        hasPendingContent = true
        requestLayout()
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        if (hasPendingContent) {
            hasPendingContent = false
            val next = pendingContent
            pendingContent = null
            setContent(next)
        }
        super.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }
}
