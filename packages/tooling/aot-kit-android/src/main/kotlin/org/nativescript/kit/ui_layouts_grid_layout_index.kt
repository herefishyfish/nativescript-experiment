// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import android.content.Context
import android.view.View as android_view_View
import android.view.ViewGroup
import androidx.annotation.UiThread
import org.nativescript.widgets.CommonLayoutParams
import org.nativescript.widgets.GridLayout as org_nativescript_widgets_GridLayout

@UiThread
open class GridLayout : GridLayoutBase {
    constructor() : super()

    override fun createNativeView(): Any? {
        return org_nativescript_widgets_GridLayout((this._context as Context?))
    }

    private fun itemSpecsToJson(specs: JSArray<ItemSpec>?): String {
        if (specs == null) return "[]"
        val list = specs.storage
        val n = list.size
        if (n == 0) return "[]"
        val sb = StringBuilder(n * 24 + 2)
        sb.append('[')
        var first = true
        var density = -1.0
        var i = 0
        while (i < n) {
            val spec = list[i]
            val unit = spec._unitType
            val typeInt = when (unit) {
                org.nativescript.kit.GridUnitType.AUTO -> 0
                org.nativescript.kit.GridUnitType.PIXEL -> 1
                org.nativescript.kit.GridUnitType.STAR -> 2
                else -> -1
            }
            if (typeInt >= 0) {
                if (!first) sb.append(',') else first = false
                val raw = spec._value ?: Double.NaN
                val value = if (typeInt == 1) {
                    if (density < 0.0) density = org.nativescript.kit.layout.getDisplayDensity()
                    raw * density
                } else raw
                sb.append("{\"type\":").append(typeInt).append(",\"value\":").append(jsNumberToString(value)).append('}')
            }
            i++
        }
        sb.append(']')
        return sb.toString()
    }

    fun initNativeView__GridLayout() {
        super.initNativeView()
        val jsonRows = itemSpecsToJson(this.rowsInternal)
        val jsonColumns = itemSpecsToJson(this.columnsInternal)
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_GridLayout::class.java,
            ) ?: jsCannotRead("addRowsAndColumnsFromJSON"))
            .addRowsAndColumnsFromJSON(jsonRows, jsonColumns)
    }

    override fun initNativeView() {
        super.initNativeView()
        val jsonRows = itemSpecsToJson(this.rowsInternal)
        val jsonColumns = itemSpecsToJson(this.columnsInternal)
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_GridLayout::class.java,
            ) ?: jsCannotRead("addRowsAndColumnsFromJSON"))
            .addRowsAndColumnsFromJSON(jsonRows, jsonColumns)
    }

    override fun resetNativeView() {
        (jsCast(
                this.nativeViewProtected,
                org_nativescript_widgets_GridLayout::class.java,
            ) ?: jsCannotRead("reset"))
            .reset()
        super.resetNativeView()
    }

    override fun _onRowAdded(itemSpec: ItemSpec?) {
        if (
            jsTruthy(
                jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
            )
        ) {
            (jsCast(
                    this.nativeViewProtected,
                    org_nativescript_widgets_GridLayout::class.java,
                ) ?: jsCannotRead("addRowsFromJSON"))
                .addRowsFromJSON(
                    (jsJSONStringify(
                        jsArrayOf<Any?>(
                            jsCallMethod((itemSpec ?: jsCannotRead("toJSON")), "toJSON")
                        )
                    ) ?: "undefined")
                )
        }
    }

    override fun addRows(itemSpecs: JSArray<ItemSpec>?) {
        val jsonArray: JSArray<Any?> = JSArray<Any?>()
        val nativeView: org_nativescript_widgets_GridLayout? =
            jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
        val initialized: Boolean = jsTruthy(nativeView)
        var index: Double = 0.0
        while (index < (itemSpecs ?: jsCannotRead("length")).length) {
            val itemSpec: ItemSpec? =
                (itemSpecs ?: jsCannotRead(js(index))).element(index)
            this._addRow(itemSpec)
            if (initialized) {
                jsonArray.push(
                    jsCallMethod((itemSpec ?: jsCannotRead("toJSON")), "toJSON")
                )
            }
            index += 1.0
        }
        if (initialized) {
            (nativeView ?: jsCannotRead("addRowsFromJSON")).addRowsFromJSON(
                (jsJSONStringify(
                    jsonArray.filter({ s: Any? ->
                        jsTruthy(s)
                    })
                ) ?: "undefined")
            )
        }
    }

    override fun addColumns(itemSpecs: JSArray<ItemSpec>?) {
        val jsonArray: JSArray<Any?> = JSArray<Any?>()
        val nativeView: org_nativescript_widgets_GridLayout? =
            jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
        val initialized: Boolean = jsTruthy(nativeView)
        var index: Double = 0.0
        while (index < (itemSpecs ?: jsCannotRead("length")).length) {
            val itemSpec: ItemSpec? =
                (itemSpecs ?: jsCannotRead(js(index))).element(index)
            this._addColumn(itemSpec)
            if (initialized) {
                jsonArray.push(
                    jsCallMethod((itemSpec ?: jsCannotRead("toJSON")), "toJSON")
                )
            }
            index += 1.0
        }
        if (initialized) {
            (nativeView ?: jsCannotRead("addColumnsFromJSON")).addColumnsFromJSON(
                (jsJSONStringify(
                    jsonArray.filter({ s: Any? ->
                        jsTruthy(s)
                    })
                ) ?: "undefined")
            )
        }
    }

    override fun _onColumnAdded(itemSpec: ItemSpec?) {
        if (
            jsTruthy(
                jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
            )
        ) {
            (jsCast(
                    this.nativeViewProtected,
                    org_nativescript_widgets_GridLayout::class.java,
                ) ?: jsCannotRead("addColumnsFromJSON"))
                .addColumnsFromJSON(
                    (jsJSONStringify(
                        jsArrayOf<Any?>(
                            jsCallMethod((itemSpec ?: jsCannotRead("toJSON")), "toJSON")
                        )
                    ) ?: "undefined")
                )
        }
    }

    override fun removeColumns() {
        if (jsTruthy((this._cols ?: jsCannotRead("length")).length)) {
            if (
                jsTruthy(
                    jsCast(
                        this.nativeViewProtected,
                        org_nativescript_widgets_GridLayout::class.java,
                    )
                )
            ) {
                (jsCast(
                        this.nativeViewProtected,
                        org_nativescript_widgets_GridLayout::class.java,
                    ) ?: jsCannotRead("clearColumns"))
                    .clearColumns()
            }
            (this._cols ?: jsCannotSet("length")).length = 0.0
        }
    }

    override fun removeRows() {
        if (jsTruthy((this._rows ?: jsCannotRead("length")).length)) {
            if (
                jsTruthy(
                    jsCast(
                        this.nativeViewProtected,
                        org_nativescript_widgets_GridLayout::class.java,
                    )
                )
            ) {
                (jsCast(
                        this.nativeViewProtected,
                        org_nativescript_widgets_GridLayout::class.java,
                    ) ?: jsCannotRead("clearRows"))
                    .clearRows()
            }
            (this._rows ?: jsCannotSet("length")).length = 0.0
        }
    }

    override fun _onRowRemoved(itemSpec: ItemSpec?, index: Double) {
        if (
            jsTruthy(
                jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
            )
        ) {
            (jsCast(
                    this.nativeViewProtected,
                    org_nativescript_widgets_GridLayout::class.java,
                ) ?: jsCannotRead("removeRowAt"))
                .removeRowAt(index.toLong().toInt())
        }
    }

    override fun _onColumnRemoved(itemSpec: ItemSpec?, index: Double) {
        if (
            jsTruthy(
                jsCast(this.nativeViewProtected, org_nativescript_widgets_GridLayout::class.java)
            )
        ) {
            (jsCast(
                    this.nativeViewProtected,
                    org_nativescript_widgets_GridLayout::class.java,
                ) ?: jsCannotRead("removeColumnAt"))
                .removeColumnAt(index.toLong().toInt())
        }
    }

    override fun invalidate() {}

    override val jsClassName: String?
        get() = "GridLayout"

    override fun jsGet(key: String): Any? =
        when (key) {
            "initNativeView" ->
                jsFunction {
                    this.initNativeView()
                    null
                }
            "resetNativeView" ->
                jsFunction {
                    this.resetNativeView()
                    null
                }
            "_onRowAdded" ->
                jsFunction { __a ->
                    this._onRowAdded(jsCast(__a.getOrNull(0), ItemSpec::class.java))
                    null
                }
            "addRows" ->
                jsFunction { __a ->
                    this.addRows(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, ItemSpec::class.java)
                            })
                    )
                    null
                }
            "addColumns" ->
                jsFunction { __a ->
                    this.addColumns(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else
                            jsArrayFrom(__a.getOrNull(0)) {
                                jsCastCarried(it, ItemSpec::class.java)
                            })
                    )
                    null
                }
            "_onColumnAdded" ->
                jsFunction { __a ->
                    this._onColumnAdded(jsCast(__a.getOrNull(0), ItemSpec::class.java))
                    null
                }
            "removeColumns" ->
                jsFunction {
                    this.removeColumns()
                    null
                }
            "removeRows" ->
                jsFunction {
                    this.removeRows()
                    null
                }
            "_onRowRemoved" ->
                jsFunction { __a ->
                    this._onRowRemoved(
                        jsCast(__a.getOrNull(0), ItemSpec::class.java),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "_onColumnRemoved" ->
                jsFunction { __a ->
                    this._onColumnRemoved(
                        jsCast(__a.getOrNull(0), ItemSpec::class.java),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "invalidate" ->
                jsFunction {
                    this.invalidate()
                    null
                }
            "createNativeView" -> jsFunction { this.createNativeView() }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "initNativeView",
            "resetNativeView",
            "_onRowAdded",
            "addRows",
            "addColumns",
            "_onColumnAdded",
            "removeColumns",
            "removeRows",
            "_onRowRemoved",
            "_onColumnRemoved",
            "invalidate",
            "createNativeView" -> true
            else -> super<GridLayoutBase>.jsHasMember(key)
        }
}

@UiThread
object Core_ui_layouts_grid_layout_index {
    fun makeNativeSetter(setter: (CommonLayoutParams, Any?) -> Unit): Any? {
        return JSMethod.unary { __self, __a0 ->
            val __this: View? = (__self as? View)
            val value: Any? = __a0
            (fun() {
                val nativeView: android_view_View? =
                    jsCast(jsGet(__this, "nativeViewProtected"), android_view_View::class.java)
                val lp: ViewGroup.LayoutParams? = kotlin.run {
                    val __v_1 = (nativeView ?: jsCannotRead("getLayoutParams")).getLayoutParams()
                    if (jsTruthy(__v_1)) __v_1 else (CommonLayoutParams() as ViewGroup.LayoutParams)
                }
                if ((lp is CommonLayoutParams)) {
                    setter((lp as CommonLayoutParams), value)
                    (nativeView ?: jsCannotRead("setLayoutParams")).setLayoutParams(
                        (lp as CommonLayoutParams)
                    )
                }
            })()
        }
    }

    fun __init() {
        try {
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_grid_layout_grid_layout_common.rowProperty.setNative?.key
                    ?: "undefined"),
                Core_ui_layouts_grid_layout_index.makeNativeSetter(
                    run<(CommonLayoutParams, Any?) -> Unit> {
                        val __f = { lp: CommonLayoutParams?, value: Double ->
                            kotlin.run {
                                (lp ?: jsCannotSet("row")).row = value.toLong().toInt()
                                (lp ?: jsCannotSet("row")).row
                            }
                        };
                        { __a0: CommonLayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_grid_layout_grid_layout_common.columnProperty.setNative?.key
                    ?: "undefined"),
                Core_ui_layouts_grid_layout_index.makeNativeSetter(
                    run<(CommonLayoutParams, Any?) -> Unit> {
                        val __f = { lp: CommonLayoutParams?, value: Double ->
                            kotlin.run {
                                (lp ?: jsCannotSet("column")).column = value.toLong().toInt()
                                (lp ?: jsCannotSet("column")).column
                            }
                        };
                        { __a0: CommonLayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_grid_layout_grid_layout_common.rowSpanProperty.setNative?.key
                    ?: "undefined"),
                Core_ui_layouts_grid_layout_index.makeNativeSetter(
                    run<(CommonLayoutParams, Any?) -> Unit> {
                        val __f = { lp: CommonLayoutParams?, value: Double ->
                            kotlin.run {
                                (lp ?: jsCannotSet("rowSpan")).rowSpan = value.toLong().toInt()
                                (lp ?: jsCannotSet("rowSpan")).rowSpan
                            }
                        };
                        { __a0: CommonLayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
            jsSet(
                JSPrototypes.of(View::class.java),
                (Core_ui_layouts_grid_layout_grid_layout_common.columnSpanProperty.setNative?.key
                    ?: "undefined"),
                Core_ui_layouts_grid_layout_index.makeNativeSetter(
                    run<(CommonLayoutParams, Any?) -> Unit> {
                        val __f = { lp: CommonLayoutParams?, value: Double ->
                            kotlin.run {
                                (lp ?: jsCannotSet("columnSpan")).columnSpan =
                                    value.toLong().toInt()
                                (lp ?: jsCannotSet("columnSpan")).columnSpan
                            }
                        };
                        { __a0: CommonLayoutParams, __a1: Any? ->
                            __f(__a0, jsConvertedNumber(__a1))
                        }
                    }
                ),
            )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
