// Generated from @nativescript/core by tools/kit: edit core, not this file.
package org.nativescript.kit

import android.animation.Animator
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.StateListAnimator
import android.app.Activity
import android.app.Dialog
import android.content.Context
import android.content.DialogInterface
import android.content.res.Configuration
import android.content.res.Resources
import android.graphics.Color as android_graphics_Color
import android.graphics.Rect
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.Drawable
import android.os.Bundle
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View as android_view_View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowInsetsController
import android.view.WindowManager
import androidx.activity.OnBackPressedCallback as androidx_activity_OnBackPressedCallback
import androidx.annotation.AnyThread
import androidx.annotation.UiThread
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.app.AppCompatDialog
import androidx.fragment.app.DialogFragment as androidx_fragment_app_DialogFragment
import androidx.fragment.app.FragmentActivity
import androidx.fragment.app.FragmentManager
import java.nio.ByteBuffer
import java.util.Arrays
import org.nativescript.widgets.BorderDrawable
import org.nativescript.widgets.CommonLayoutParams
import org.nativescript.widgets.ContentLayout
import org.nativescript.widgets.LayoutBase as org_nativescript_widgets_LayoutBase
import org.nativescript.widgets.OriginPoint
import org.nativescript.widgets.Utils
import org.nativescript.widgets.ViewHelper as org_nativescript_widgets_ViewHelper

@UiThread
class OnBackPressedCallback : androidx_activity_OnBackPressedCallback {
    private val __realm: JSRealm? = JSRealm.current()

    constructor(p0: Boolean) : super(p0)

    @AnyThread
    override fun handleOnBackPressed() {
        jsElsewhere(__realm)?.let {
            return it.later { this.handleOnBackPressed() }
        }
        jsReport {
            jsOnMainThread {
                val dialog: Any? =
                    jsCallMethodIfPresent(jsGet(this, "_dialog"), "get")
                if (!jsTruthy(dialog)) {
                    kotlin.run { this.isEnabled = false }
                    return
                }
                val view: Any? = jsGet(jsGet(dialog, "fragment"), "owner")
                val args: Any? =
                    jsObjectOf(
                        "eventName" to "activityBackPressed",
                        "object" to view,
                        "activity" to jsGet(view, "_context"),
                        "cancel" to false,
                    )
                jsCallMethod(
                    jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                    "notify",
                    args,
                )
                if (jsTruthy(jsConvertedBooleanOrNull(jsGet(args, "cancel")))) {
                    return
                }
                jsCallMethod(view, "notify", args)
                if (!jsTruthy(jsConvertedBooleanOrNull(jsGet(args, "cancel")))) {
                    kotlin.run { this.isEnabled = false }
                    jsCallMethod(
                        jsCallMethod(dialog, "getOnBackPressedDispatcher"),
                        "onBackPressed",
                    )
                    kotlin.run { this.isEnabled = true }
                }
            }
        }
    }
}

@UiThread
class TouchListenerImpl : android_view_View.OnTouchListener {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var owner: JSWeakRef<View>? = null

    constructor(owner: View?) : super() {
        this.owner = JSWeakRef<View>(jsWeakRefTarget(owner))
    }

    @AnyThread
    override fun onTouch(view: android_view_View?, event: MotionEvent?): Boolean {
        jsElsewhere(__realm)?.let {
            return it.await { this.onTouch(view, event) }
        }
        return jsReportedOr(false) {
            jsOnMainThread {
                val owner: View? = (this.owner ?: jsCannotRead("get")).get()
                if (!jsTruthy(owner)) {
                    return false
                }
                (owner ?: jsCannotRead("handleGestureTouch")).handleGestureTouch(
                    event
                )
                val nativeView: android_view_View? =
                    jsCast(
                        (owner ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                        android_view_View::class.java,
                    )
                if (
                    !jsTruthy(nativeView) ||
                        !jsTruthy(jsJavaGet((nativeView ?: jsObjectRequired()), "onTouchEvent"))
                ) {
                    return false
                }
                return (nativeView ?: jsCannotRead("onTouchEvent")).onTouchEvent(
                    event
                )
            }
        }
    }
}

@UiThread
class DialogImpl : AppCompatDialog {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var fragment: DialogFragmentImpl? = null

    constructor(
        fragment: DialogFragmentImpl?,
        context: Context?,
        themeResId: Double,
    ) : super(
        ((context ?: jsObjectRequired()) ?: jsUncheckedNull<Context>()),
        themeResId.toLong().toInt(),
    ) {
        this.fragment = fragment
        if (
            (Core_utils_constants.SDK_VERSION >= 33.0 &&
                jsTruthy(OnBackPressedCallback::class.java))
        ) {
            val callback: Any? = OnBackPressedCallback(true)
            jsSet(callback, "_dialog", JSWeakRef<DialogImpl>(this))
            this.onBackPressedDispatcher.addCallback(
                this,
                (callback as androidx_activity_OnBackPressedCallback),
            )
        }
    }

    @AnyThread
    override fun onDetachedFromWindow() {
        jsElsewhere(__realm)?.let {
            return it.later { this.onDetachedFromWindow() }
        }
        jsReport {
            jsOnMainThread {
                super.onDetachedFromWindow()
                this.fragment = null
            }
        }
    }

    @AnyThread
    override fun onBackPressed() {
        jsElsewhere(__realm)?.let {
            return it.later { this.onBackPressed() }
        }
        jsReport {
            jsOnMainThread {
                if (Core_utils_constants.SDK_VERSION >= 33.0) {
                    super.onBackPressed()
                    return
                }
                val view: View? = (this.fragment ?: jsCannotRead("owner")).owner
                val args: Any? =
                    jsObjectOf(
                        "eventName" to "activityBackPressed",
                        "object" to view,
                        "activity" to (view ?: jsCannotRead("_context"))._context,
                        "cancel" to false,
                    )
                jsCallMethod(
                    jsGet(Core_globals_global_utils.getNativeScriptGlobals(), "events"),
                    "notify",
                    args,
                )
                if (jsTruthy(jsConvertedBooleanOrNull(jsGet(args, "cancel")))) {
                    return
                }
                (view ?: jsCannotRead("notify")).notify(args)
                if (
                    !jsTruthy(jsConvertedBooleanOrNull(jsGet(args, "cancel"))) &&
                        !((view ?: jsCannotRead("onBackPressed")).onBackPressed())
                ) {
                    super.onBackPressed()
                }
            }
        }
    }
}

@UiThread
class DialogFragmentImpl : androidx_fragment_app_DialogFragment {
    private val __realm: JSRealm? = JSRealm.current()
    @JvmField var owner: View? = null
    @JvmField var _fullscreen: Boolean = false
    @JvmField var _windowSoftInputMode: Double = 0.0
    @JvmField var _animated: Boolean = false
    @JvmField var _stretched: Boolean = false
    @JvmField var _cancelable: Boolean = false
    @JvmField var _nightMode: Double = 0.0
    lateinit var _shownCallback: () -> Unit
    lateinit var _dismissCallback: () -> Unit
    @JvmField var activity: JSWeakRef<Activity>? = null

    constructor() : super()

    @AnyThread
    override fun onCreate(savedInstanceState: Bundle?) {
        jsElsewhere(__realm)?.let {
            return it.await { this.onCreate(savedInstanceState) }
        }
        jsReport {
            jsOnMainThread {
                super.onCreate(savedInstanceState)
                val ownerId: Double =
                    ((this.getArguments()?.getInt(Core_ui_core_view_index.DOMID)
                            ?: jsObjectRequired())
                        ?.toDouble() ?: Double.NaN)
                val options: Any? = Core_ui_core_view_index.getModalOptions(ownerId)
                if (savedInstanceState != null && jsStrictEquals(options, null)) {
                    this.dismissAllowingStateLoss()
                }
            }
        }
    }

    @AnyThread
    override fun onCreateDialog(savedInstanceState: Bundle?): Dialog {
        jsElsewhere(__realm)?.let {
            return it.await { this.onCreateDialog(savedInstanceState) }
        }
        jsOnMainThread {
            val __result: Dialog? =
                (fun(): Dialog? {
                    val ownerId: Double =
                        (this.getArguments() ?: jsCannotRead("getInt"))
                            .getInt(Core_ui_core_view_index.DOMID)
                            .toDouble()
                    val options: Any? =
                        Core_ui_core_view_index.getModalOptions(ownerId)
                    this.owner = jsCast(jsGet(options, "owner"), View::class.java)
                    (this.owner ?: jsCannotSet("_dialogFragment"))._dialogFragment =
                        this
                    this._fullscreen =
                        (jsConvertedBooleanOrNull(jsGet(options, "fullscreen")) ?: false)
                    this._animated =
                        (jsConvertedBooleanOrNull(jsGet(options, "animated")) ?: false)
                    this._cancelable =
                        (jsConvertedBooleanOrNull(jsGet(options, "cancelable")) ?: false)
                    this._stretched =
                        (jsConvertedBooleanOrNull(jsGet(options, "stretched")) ?: false)
                    this._dismissCallback =
                        jsFunction0<Unit>(jsGet(options, "dismissCallback"))
                    this._shownCallback =
                        jsFunction0<Unit>(jsGet(options, "shownCallback"))
                    this._windowSoftInputMode =
                        (jsConvertedNumberOrNull(jsGet(options, "windowSoftInputMode"))
                            ?: Double.NaN)
                    this.setStyle(
                        androidx_fragment_app_DialogFragment.STYLE_NO_TITLE,
                        0,
                    )
                    val theme: Double =
                        (if (this._fullscreen)
                            (this.getActivity() ?: jsCannotRead("getApplicationInfo"))
                                .getApplicationInfo()
                                .theme
                                .toDouble()
                        else this.getTheme().toDouble())
                    val dialog: DialogImpl =
                        DialogImpl(
                            this,
                            ((this.getActivity() ?: jsObjectRequired()) as Context),
                            theme,
                        )
                    if (this._fullscreen) {
                        this._nightMode = this.getNightMode()
                        Core_utils_native_helper.android.enableEdgeToEdge(
                            ((this.getActivity() ?: jsObjectRequired()) as AppCompatActivity),
                            (dialog.getWindow() ?: JSNull),
                            null,
                        )
                    }
                    if (!this._fullscreen && !this._stretched) {
                        (this.owner ?: jsCannotSet("horizontalAlignment"))
                            .horizontalAlignment = "center"
                        (this.owner ?: jsCannotSet("verticalAlignment"))
                            .verticalAlignment = "middle"
                    } else {
                        (this.owner ?: jsCannotSet("horizontalAlignment"))
                            .horizontalAlignment = "stretch"
                        (this.owner ?: jsCannotSet("verticalAlignment"))
                            .verticalAlignment = "stretch"
                    }
                    if (this._animated) {
                        (dialog.getWindow() ?: jsCannotRead("setWindowAnimations"))
                            .setWindowAnimations(
                                Core_ui_core_view_index.styleAnimationDialog.toLong().toInt()
                            )
                    }
                    dialog.setCanceledOnTouchOutside(this._cancelable)
                    return dialog
                })()
            return jsJavaResult(__result, "onCreateDialog")
        }
    }

    @AnyThread
    override fun onCreateView(
        inflater: LayoutInflater,
        container: ViewGroup?,
        savedInstanceState: Bundle?,
    ): android_view_View? {
        jsElsewhere(__realm)?.let {
            return it.await { this.onCreateView(inflater, container, savedInstanceState) }
        }
        return jsReportedOr(null) {
            jsOnMainThread {
                val owner: View? = this.owner
                this.activity =
                    jsAs<JSWeakRef<Activity>?>(
                        JSWeakRef<FragmentActivity>((this.getActivity() ?: jsObjectRequired()))
                    )
                (owner ?: jsCannotRead("_setupAsRootView"))._setupAsRootView(
                    (this.getActivity() ?: JSNull)
                )
                (owner ?: jsCannotSet("_isAddedToNativeVisualTree"))
                    ._isAddedToNativeVisualTree = true
                val window: Window? =
                    (this.getDialog() ?: jsCannotRead("getWindow")).getWindow()
                (window ?: jsCannotRead("setSoftInputMode")).setSoftInputMode(
                    this._windowSoftInputMode.toLong().toInt()
                )
                return jsCast(
                    (owner ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                    android_view_View::class.java,
                )
            }
        }
    }

    @AnyThread
    override fun onStart() {
        jsElsewhere(__realm)?.let {
            return it.later { this.onStart() }
        }
        jsReport {
            jsOnMainThread {
                super.onStart()
                if (this._fullscreen) {
                    val window: Window? =
                        (this.getDialog() ?: jsCannotRead("getWindow")).getWindow()
                    val length: Double =
                        ViewGroup.LayoutParams.MATCH_PARENT.toDouble()
                    (window ?: jsCannotRead("setLayout")).setLayout(
                        length.toLong().toInt(),
                        length.toLong().toInt(),
                    )
                    (window ?: jsCannotRead("setBackgroundDrawable"))
                        .setBackgroundDrawable(ColorDrawable(android_graphics_Color.WHITE))
                }
                val owner: View? = this.owner
                if (
                    (jsTruthy(owner) && !((owner ?: jsCannotRead("isLoaded")).isLoaded))
                ) {
                    (owner ?: jsCannotRead("callLoaded")).callLoaded()
                }
                this._shownCallback()
            }
        }
    }

    fun getNightMode(): Double {
        return jsBitAnd(
            this.getResources().getConfiguration().uiMode.toDouble(),
            Configuration.UI_MODE_NIGHT_MASK.toDouble(),
        )
    }

    @AnyThread
    override fun onConfigurationChanged(newConfig: Configuration) {
        jsElsewhere(__realm)?.let {
            return it.later { this.onConfigurationChanged(newConfig) }
        }
        jsReport {
            jsOnMainThread {
                val newConfig: Configuration? = newConfig
                super.onConfigurationChanged(
                    ((newConfig ?: jsObjectRequired()) ?: jsUncheckedNull<Configuration>())
                )
                if (!this._fullscreen) {
                    return
                }
                val nightMode: Double =
                    jsBitAnd(
                        (newConfig ?: jsCannotRead("uiMode")).uiMode.toDouble(),
                        Configuration.UI_MODE_NIGHT_MASK.toDouble(),
                    )
                if (this._nightMode == nightMode) {
                    return
                }
                this._nightMode = nightMode
                val activity: FragmentActivity? = this.getActivity()
                val window: Window? =
                    (this.getDialog()?.getWindow() ?: jsObjectRequired())
                if ((jsTruthy(activity) && jsTruthy(window))) {
                    Core_utils_native_helper.android.enableEdgeToEdge(
                        ((activity ?: jsObjectRequired()) as AppCompatActivity),
                        window,
                        null,
                    )
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    @AnyThread
    override fun onDismiss(dialog: DialogInterface) {
        jsElsewhere(__realm)?.let {
            return it.later { this.onDismiss(dialog) }
        }
        jsReport {
            jsOnMainThread {
                val dialog: DialogInterface? = dialog
                super.onDismiss(
                    ((dialog ?: jsObjectRequired()) ?: jsUncheckedNull<DialogInterface>())
                )
                val manager: FragmentManager? = this.getFragmentManager()
                val activity: Activity? = this.activity?.get()
                if (
                    (jsTruthy(manager) && !jsTruthy(activity?.isChangingConfigurations()))
                ) {
                    Core_ui_core_view_index.removeModal(
                        (((this.owner ?: jsCannotRead("_domId"))._domId ?: Double.NaN)
                            ?: Double.NaN)
                    )
                    this._dismissCallback()
                }
                val owner: View? = this.owner
                if (
                    (jsTruthy(owner) && (owner ?: jsCannotRead("isLoaded")).isLoaded)
                ) {
                    (owner ?: jsCannotRead("callUnloaded")).callUnloaded()
                }
            }
        }
    }

    @AnyThread
    override fun onDestroy() {
        jsElsewhere(__realm)?.let {
            return it.later { this.onDestroy() }
        }
        jsReport {
            jsOnMainThread {
                super.onDestroy()
                val owner: View? = this.owner
                val activity: Activity? = this.activity?.get()
                if (!jsTruthy(activity?.isChangingConfigurations())) {
                    this.activity = null
                }
                if (jsTruthy(owner)) {
                    if ((owner ?: jsCannotRead("isLoaded")).isLoaded) {
                        (owner ?: jsCannotRead("callUnloaded")).callUnloaded()
                    }
                    (owner ?: jsCannotSet("_isAddedToNativeVisualTree"))
                        ._isAddedToNativeVisualTree = false
                    (owner ?: jsCannotRead("_tearDownUI"))._tearDownUI(true)
                }
            }
        }
    }
}

@UiThread
class Inset : JSStringConvertible, JSToJSON, JSExpando {
    @JvmField var view: JSDataView? = null
    @JvmField var data: JSArrayBuffer? = null

    constructor(data: ByteBuffer?) {
        this.data =
            jsCast(JSArrayBuffer.from((data as ByteBuffer)), JSArrayBuffer::class.java)
        this.view = JSDataView((this.data ?: jsObjectRequired()))
    }

    var left: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_LEFT,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_LEFT,
                value,
                true,
            )
        }

    var top: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_TOP,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_TOP,
                value,
                true,
            )
        }

    var right: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_RIGHT,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_RIGHT,
                value,
                true,
            )
        }

    var bottom: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_BOTTOM,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_BOTTOM,
                value,
                true,
            )
        }

    var imeBottom: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_BOTTOM_IME,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_BOTTOM_IME,
                value,
                true,
            )
        }

    var leftConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_LEFT_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_LEFT_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var topConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_TOP_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_TOP_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var rightConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_RIGHT_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_RIGHT_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var bottomConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_BOTTOM_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_BOTTOM_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var imeBottomConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_BOTTOM_IME_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_BOTTOM_IME_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var cutoutLeft: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_LEFT,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_LEFT,
                value,
                true,
            )
        }

    var cutoutTop: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_TOP,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_TOP,
                value,
                true,
            )
        }

    var cutoutRight: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_RIGHT,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_RIGHT,
                value,
                true,
            )
        }

    var cutoutBottom: Double
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_BOTTOM,
                true,
            )
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_BOTTOM,
                value,
                true,
            )
        }

    var cutoutLeftConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_LEFT_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_LEFT_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var cutoutTopConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_TOP_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_TOP_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var cutoutRightConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_RIGHT_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_RIGHT_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    var cutoutBottomConsumed: Boolean
        get() {
            return (this.view ?: jsCannotRead("getInt32")).getInt32(
                Core_ui_core_view_index.INSET_CUTOUT_BOTTOM_CONSUMED,
                true,
            ) > 0.0
        }
        set(value) {
            (this.view ?: jsCannotRead("setInt32")).setInt32(
                Core_ui_core_view_index.INSET_CUTOUT_BOTTOM_CONSUMED,
                (if (value) 1.0 else 0.0),
                true,
            )
        }

    override fun toString(): String {
        return ("Inset: left=${js(this.left)}, top=${js(this.top)}, right=${js(this.right)}, bottom=${js(this.bottom)}, imeBottom=${js(this.imeBottom)}, " +
            "leftConsumed=${js(this.leftConsumed)}, topConsumed=${js(this.topConsumed)}, " +
            "rightConsumed=${js(this.rightConsumed)}, bottomConsumed=${js(this.bottomConsumed)}, imeBottomConsumed=${js(this.imeBottomConsumed)}, " +
            "cutoutLeft=${js(this.cutoutLeft)}, cutoutTop=${js(this.cutoutTop)}, cutoutRight=${js(this.cutoutRight)}, cutoutBottom=${js(this.cutoutBottom)}, " +
            "cutoutLeftConsumed=${js(this.cutoutLeftConsumed)}, cutoutTopConsumed=${js(this.cutoutTopConsumed)}, " +
            "cutoutRightConsumed=${js(this.cutoutRightConsumed)}, cutoutBottomConsumed=${js(this.cutoutBottomConsumed)}")
    }

    fun toJSON(): Object_left_top_right_bottom_imeBottom_leftConsumed_topConsumed__18? {
        return Object_left_top_right_bottom_imeBottom_leftConsumed_topConsumed__18(
            left = this.left,
            top = this.top,
            right = this.right,
            bottom = this.bottom,
            imeBottom = this.imeBottom,
            leftConsumed = this.leftConsumed,
            topConsumed = this.topConsumed,
            rightConsumed = this.rightConsumed,
            bottomConsumed = this.bottomConsumed,
            imeBottomConsumed = this.imeBottomConsumed,
            cutoutLeft = this.cutoutLeft,
            cutoutTop = this.cutoutTop,
            cutoutRight = this.cutoutRight,
            cutoutBottom = this.cutoutBottom,
            cutoutLeftConsumed = this.cutoutLeftConsumed,
            cutoutTopConsumed = this.cutoutTopConsumed,
            cutoutRightConsumed = this.cutoutRightConsumed,
            cutoutBottomConsumed = this.cutoutBottomConsumed,
        )
    }

    override var jsExpando: JSObject? = null

    override fun jsToJSON(key: String): Any? = jsBox(this.toJSON())

    override val jsKeys: List<String>
        get() =
            ArrayList<String>(6).also { __k ->
                if (data != null) __k.add("data")
                if (view != null) __k.add("view")
                jsExpando?.let { __k.addAll(it.jsKeys) }
            }

    override val jsClassName: String?
        get() = "Inset"

    override fun jsGet(key: String): Any? =
        when (key) {
            "view" -> this.view
            "data" -> this.data
            "left" -> this.left
            "top" -> this.top
            "right" -> this.right
            "bottom" -> this.bottom
            "imeBottom" -> this.imeBottom
            "leftConsumed" -> this.leftConsumed
            "topConsumed" -> this.topConsumed
            "rightConsumed" -> this.rightConsumed
            "bottomConsumed" -> this.bottomConsumed
            "imeBottomConsumed" -> this.imeBottomConsumed
            "cutoutLeft" -> this.cutoutLeft
            "cutoutTop" -> this.cutoutTop
            "cutoutRight" -> this.cutoutRight
            "cutoutBottom" -> this.cutoutBottom
            "cutoutLeftConsumed" -> this.cutoutLeftConsumed
            "cutoutTopConsumed" -> this.cutoutTopConsumed
            "cutoutRightConsumed" -> this.cutoutRightConsumed
            "cutoutBottomConsumed" -> this.cutoutBottomConsumed
            "toJSON" -> jsFunction { this.toJSON() }
            else -> jsExpandoGet(this, key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "view" -> this.view = jsCast(value, JSDataView::class.java)
            "data" -> this.data = jsCast(value, JSArrayBuffer::class.java)
            "left" -> this.left = jsToNumber(value)
            "top" -> this.top = jsToNumber(value)
            "right" -> this.right = jsToNumber(value)
            "bottom" -> this.bottom = jsToNumber(value)
            "imeBottom" -> this.imeBottom = jsToNumber(value)
            "leftConsumed" -> this.leftConsumed = jsTruthy(value)
            "topConsumed" -> this.topConsumed = jsTruthy(value)
            "rightConsumed" -> this.rightConsumed = jsTruthy(value)
            "bottomConsumed" -> this.bottomConsumed = jsTruthy(value)
            "imeBottomConsumed" -> this.imeBottomConsumed = jsTruthy(value)
            "cutoutLeft" -> this.cutoutLeft = jsToNumber(value)
            "cutoutTop" -> this.cutoutTop = jsToNumber(value)
            "cutoutRight" -> this.cutoutRight = jsToNumber(value)
            "cutoutBottom" -> this.cutoutBottom = jsToNumber(value)
            "cutoutLeftConsumed" -> this.cutoutLeftConsumed = jsTruthy(value)
            "cutoutTopConsumed" -> this.cutoutTopConsumed = jsTruthy(value)
            "cutoutRightConsumed" -> this.cutoutRightConsumed = jsTruthy(value)
            "cutoutBottomConsumed" -> this.cutoutBottomConsumed = jsTruthy(value)
            else -> jsExpandoSet(this, key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "left",
            "top",
            "right",
            "bottom",
            "imeBottom",
            "leftConsumed",
            "topConsumed",
            "rightConsumed",
            "bottomConsumed",
            "imeBottomConsumed",
            "cutoutLeft",
            "cutoutTop",
            "cutoutRight",
            "cutoutBottom",
            "cutoutLeftConsumed",
            "cutoutTopConsumed",
            "cutoutRightConsumed",
            "cutoutBottomConsumed",
            "toJSON" -> true
            else -> false
        }
}

@UiThread
open class View : ViewCommon, JSNativeSymbolDispatch {
    private var _cachedDrawable: Drawable? = null
    private var _cachedDrawableInit: Boolean = false
    @get:JvmName("__get__dialogFragment")
    @set:JvmName("__set__dialogFragment")
    var _dialogFragment: androidx_fragment_app_DialogFragment? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 47, "_dialogFragment")
        }

    @get:JvmName("__get_touchListenerIsSet")
    @set:JvmName("__set_touchListenerIsSet")
    var touchListenerIsSet: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 49, "touchListenerIsSet")
        }

    @get:JvmName("__get_touchListener")
    @set:JvmName("__set_touchListener")
    var touchListener: android_view_View.OnTouchListener? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 50, "touchListener")
        }

    @get:JvmName("__get_layoutChangeListenerIsSet")
    @set:JvmName("__set_layoutChangeListenerIsSet")
    var layoutChangeListenerIsSet: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 51, "layoutChangeListenerIsSet")
        }

    @get:JvmName("__get_layoutChangeListener")
    @set:JvmName("__set_layoutChangeListener")
    var layoutChangeListener: android_view_View.OnLayoutChangeListener? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 52, "layoutChangeListener")
        }

    @get:JvmName("__get__rootManager")
    @set:JvmName("__set__rootManager")
    var _rootManager: FragmentManager? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 53, "_rootManager")
        }

    @get:JvmName("__get_insetListenerIsSet")
    @set:JvmName("__set_insetListenerIsSet")
    var insetListenerIsSet: Boolean? = null
        set(value) {
            field = value
            jsMadeNote1(1L shl 54, "insetListenerIsSet")
        }

    init {
        this.effectiveLeft = 0.0
        this.effectiveTop = 0.0
    }

    constructor() : super()

    override val isLayoutRequired: Boolean
        get() {
            return !this.isLayoutValid
        }

    override val isLayoutValid: Boolean
        get() {
            if (
                jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            ) {
                return !((jsCast(
                        this.nativeViewProtected,
                        android_view_View::class.java,
                    ) ?: jsCannotRead("isLayoutRequested"))
                    .isLayoutRequested())
            }
            return false
        }

    open val _hasFragments: Boolean
        get() {
            return false
        }

    override fun _observe(type: Double, callback: (Any?) -> Unit, thisArg: Any?) {
        super._observe(type, callback, thisArg)
        if (this.isLoaded && !jsTruthy(this.touchListenerIsSet)) {
            this.setOnTouchListener()
        }
    }

    fun addEventListener__View(
        eventName: String?,
        callback: (EventData) -> Unit,
        thisArg: Any? = null,
        once: Boolean? = null,
    ) {
        val eventNames = eventName
        super.addEventListener(eventNames, callback, thisArg, once)
        val isLayoutEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.layoutChangedEvent,
                ) != -1.0
            else false)
        if (
            this.isLoaded && !jsTruthy(this.layoutChangeListenerIsSet) && isLayoutEvent
        ) {
            this.setOnLayoutChangeListener()
        }
        val isInsetEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.androidOverflowInsetEvent,
                ) != -1.0
            else false)
        if (!jsTruthy(this.insetListenerIsSet) && isInsetEvent) {
            this.setInsetListener()
        }
    }

    override fun addEventListener(
        eventName: String?,
        callback: (EventData) -> Unit,
        thisArg: Any?,
        once: Boolean?,
    ) {
        val eventNames = eventName
        super.addEventListener(eventNames, callback, thisArg, once)
        val isLayoutEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.layoutChangedEvent,
                ) != -1.0
            else false)
        if (
            this.isLoaded && !jsTruthy(this.layoutChangeListenerIsSet) && isLayoutEvent
        ) {
            this.setOnLayoutChangeListener()
        }
        val isInsetEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.androidOverflowInsetEvent,
                ) != -1.0
            else false)
        if (!jsTruthy(this.insetListenerIsSet) && isInsetEvent) {
            this.setInsetListener()
        }
    }

    fun removeEventListener__View(
        eventName: String?,
        callback: ((EventData) -> Unit)? = null,
        thisArg: Any? = null,
    ) {
        val eventNames = eventName
        super.removeEventListener(eventNames, callback, thisArg)
        val isLayoutEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.layoutChangedEvent,
                ) != -1.0
            else false)
        if (
            jsAnd(this.isLoaded) { (this.layoutChangeListenerIsSet ?: false) } &&
                isLayoutEvent &&
                !this.needsOnLayoutChangeListener()
        ) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("removeOnLayoutChangeListener"))
                .removeOnLayoutChangeListener(this.layoutChangeListener)
            this.layoutChangeListenerIsSet = false
        }
        val isInsetEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.androidOverflowInsetEvent,
                ) != -1.0
            else false)
        if (
            (jsTruthy(this.insetListenerIsSet) && isInsetEvent) && !this.needsInsetListener()
        ) {
            this.clearInsetListener()
        }
    }

    override fun removeEventListener(
        eventName: String?,
        callback: ((EventData) -> Unit)?,
        thisArg: Any?,
    ) {
        val eventNames = eventName
        super.removeEventListener(eventNames, callback, thisArg)
        val isLayoutEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.layoutChangedEvent,
                ) != -1.0
            else false)
        if (
            jsAnd(this.isLoaded) { (this.layoutChangeListenerIsSet ?: false) } &&
                isLayoutEvent &&
                !this.needsOnLayoutChangeListener()
        ) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("removeOnLayoutChangeListener"))
                .removeOnLayoutChangeListener(this.layoutChangeListener)
            this.layoutChangeListenerIsSet = false
        }
        val isInsetEvent: Boolean =
            (if (jsTypeof(eventNames) == "string")
                jsIndexOf(
                    (((eventNames ?: "undefined") ?: jsCannotRead("indexOf"))
                        ?: jsCannotRead("indexOf")),
                    ViewCommon.androidOverflowInsetEvent,
                ) != -1.0
            else false)
        if (
            (jsTruthy(this.insetListenerIsSet) && isInsetEvent) && !this.needsInsetListener()
        ) {
            this.clearInsetListener()
        }
    }

    open fun setInsetListener() {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            if (
                jsTruthy(
                    jsGet(
                        ((jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsObjectRequired())),
                        "setInsetListener",
                    )
                )
            ) {
                val ref: JSWeakRef<View> = JSWeakRef<View>(this)
                jsCallMethod(
                    ((jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsObjectRequired())),
                    "setInsetListener",
                    object : org_nativescript_widgets_LayoutBase.WindowInsetListener {
                        private val __realm: JSRealm? = JSRealm.current()

                        @AnyThread
                        override fun onApplyWindowInsets(param0: ByteBuffer?) {
                            jsElsewhere(__realm)?.let {
                                return it.await { this.onApplyWindowInsets(param0) }
                            }
                            jsReport {
                                jsOnMainThread {
                                    val owner: View? = ref.get()
                                    if (!jsTruthy(owner)) {
                                        return
                                    }
                                    val inset: Inset =
                                        Inset((param0 ?: jsObjectRequired()))
                                    val args: Object_eventName_object_inset =
                                        Object_eventName_object_inset(
                                            eventName = ViewCommon.androidOverflowInsetEvent,
                                            `object` = (owner ?: jsObjectRequired()),
                                            inset = inset,
                                        )
                                    (owner ?: jsCannotRead("notify")).notify(args)
                                }
                            }
                        }
                    },
                )
                this.insetListenerIsSet = true
            }
        }
    }

    open fun clearInsetListener() {
        this.insetListenerIsSet = false
        val nativeView: Any? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (jsTruthy(jsGetOptional(nativeView, "setInsetListener"))) {
            jsCallMethod(nativeView, "setInsetListener", jsNull)
        }
    }

    open fun needsInsetListener(): Boolean {
        return this.hasListeners(ViewCommon.androidOverflowInsetEvent)
    }

    fun _getChildFragmentManager__View(): FragmentManager? {
        return null
    }

    open fun _getChildFragmentManager(): FragmentManager? {
        return null
    }

    open fun _getRootFragmentManager(): FragmentManager? {
        if ((!jsTruthy(this._rootManager) && jsTruthy(this._context))) {
            this._rootManager =
                (jsCastCarried(this._context, FragmentActivity::class.java))
                    .getSupportFragmentManager()
        }
        return this._rootManager
    }

    override fun _getFragmentManager(): Any? {
        var manager: FragmentManager? =
            jsCast(this._manager, FragmentManager::class.java)
        if (!jsTruthy(manager)) {
            var view: ViewBase? = this
            var frameOrTabViewItemFound: Boolean = false
            while (jsTruthy(view)) {
                var dialogFragment: androidx_fragment_app_DialogFragment? = null
                if ((view is View)) {
                    dialogFragment = (view as View)._dialogFragment
                }
                if (jsTruthy(dialogFragment)) {
                    manager =
                        (dialogFragment ?: jsCannotRead("getChildFragmentManager"))
                            .getChildFragmentManager()
                    break
                }
                val fragments: Any? = view
                if (jsTruthy(jsGet(fragments, "_hasFragments"))) {
                    if (frameOrTabViewItemFound) {
                        manager =
                            jsCast(
                                jsCallMethod(fragments, "_getChildFragmentManager"),
                                FragmentManager::class.java,
                            )
                        break
                    }
                    frameOrTabViewItemFound = true
                }
                view = (view ?: jsCannotRead("parent")).parent
            }
            if (!jsTruthy(manager)) {
                manager = this._getRootFragmentManager()
            }
            this._manager = manager
        }
        return manager
    }

    private fun __symbol_androidOverflowEdgeProperty_setNative__own(value: String?) {
        val nativeView: Any? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (
            jsTypeof(value) != "string" ||
                jsStrictEquals(nativeView, jsNull) ||
                jsIsNullish(nativeView)
        ) {
            return
        }
        if (!(jsHasKey(nativeView, "setOverflowEdge"))) {
            return
        }
        when ((value ?: "undefined")) {
            "none" -> {
                jsCallMethod(
                    nativeView,
                    "setOverflowEdge",
                    Core_ui_core_view_overflow_edges.OverflowEdgeNone,
                )
            }
            "ignore" -> {
                jsCallMethod(
                    nativeView,
                    "setOverflowEdge",
                    Core_ui_core_view_overflow_edges.OverflowEdgeIgnore,
                )
            }
            else -> {
                kotlin.run {
                    val edge: Double? =
                        Core_ui_core_view_overflow_edges.parseEdges(value)
                    if (edge != null) {
                        jsCallMethod(nativeView, "setOverflowEdge", edge)
                    }
                }
            }
        }
    }

    open fun __symbol_androidOverflowEdgeProperty_setNative(value: String?) =
        __symbol_androidOverflowEdgeProperty_setNative__own(value)

    fun onLoaded__View() {
        this._manager = null
        this._rootManager = null
        super.onLoaded()
        Core_application_helpers.setupAccessibleView(this)
        this.setOnTouchListener()
    }

    override fun onLoaded() {
        this._manager = null
        this._rootManager = null
        super.onLoaded()
        Core_application_helpers.setupAccessibleView(this)
        this.setOnTouchListener()
    }

    fun onUnloaded__View() {
        this._manager = null
        this._rootManager = null
        super.onUnloaded()
    }

    override fun onUnloaded() {
        this._manager = null
        this._rootManager = null
        super.onUnloaded()
    }

    fun onBackPressed__View(): Boolean {
        val topmostFrame: FrameBase? =
            Core_ui_frame_frame_stack.topmost(this.getNativeWindow())
        if (
            (jsTruthy(topmostFrame) &&
                (topmostFrame ?: jsCannotRead("_hasAncestorView"))._hasAncestorView(this))
        ) {
            return (topmostFrame ?: jsCannotRead("onBackPressed")).onBackPressed()
        }
        return false
    }

    override fun onBackPressed(): Boolean {
        val topmostFrame: FrameBase? =
            Core_ui_frame_frame_stack.topmost(this.getNativeWindow())
        if (
            (jsTruthy(topmostFrame) &&
                (topmostFrame ?: jsCannotRead("_hasAncestorView"))._hasAncestorView(this))
        ) {
            return (topmostFrame ?: jsCannotRead("onBackPressed")).onBackPressed()
        }
        return false
    }

    open fun handleGestureTouch(event: MotionEvent?, origin: View? = null): Any? {
        val origin: View? = origin ?: this
        val allObservers: JSArray<JSArray<GesturesObserver>>? = kotlin.run {
            val __o: Any? = this._gestureObservers
            JSArray<JSArray<GesturesObserver>>(
                jsKeysOf(__o).map {
                    jsArrayFrom(jsField(__o, it)) {
                        jsCastCarried(it, GesturesObserver::class.java)
                    }
                }
            )
        }
        for (observers in
            ((allObservers ?: jsObjectRequired()) ?: jsObjectRequired())) {
            val length: Double = (observers ?: jsCannotRead("length")).length
            if (!jsTruthy(length)) {
                continue
            }
            if (length == 1.0) {
                val entry: GesturesObserver? =
                    (observers ?: jsCannotRead("0")).element(0.0)
                if (jsTruthy(entry)) {
                    (entry ?: jsCannotRead("androidOnTouchEvent"))
                        .androidOnTouchEvent(event, origin)
                }
            } else {
                val observersCp: JSArray<GesturesObserver>? =
                    (observers ?: jsCannotRead("slice")).slice()
                var i: Double = 0.0
                while (i < length) {
                    val entry: GesturesObserver? =
                        (observersCp ?: jsCannotRead(js(i))).element(i)
                    if (jsTruthy(entry)) {
                        (entry ?: jsCannotRead("androidOnTouchEvent"))
                            .androidOnTouchEvent(event, origin)
                    }
                    i += 1.0
                }
            }
        }
        if ((this.parent is View)) {
            ((this.parent as View) ?: jsCannotRead("handleGestureTouch"))
                .handleGestureTouch(event, origin)
        }
        return null
    }

    open fun hasGestureObservers(): Boolean {
        val g = this._gestureObservers ?: return false
        if (g is JSObject) return !g.isEmpty
        return jsObjectKeys(g).length > 0.0
    }

    fun initNativeView__View() {
        super.initNativeView()
        if (this.needsOnLayoutChangeListener()) {
            this.setOnLayoutChangeListener()
        }
        if (!jsTruthy(this.insetListenerIsSet) && this.needsInsetListener()) {
            this.setInsetListener()
        }
    }

    override fun initNativeView() {
        super.initNativeView()
        if (this.needsOnLayoutChangeListener()) {
            this.setOnLayoutChangeListener()
        }
        if (!jsTruthy(this.insetListenerIsSet) && this.needsInsetListener()) {
            this.setInsetListener()
        }
    }

    open fun needsOnLayoutChangeListener(): Boolean {
        return this.hasListeners(ViewCommon.layoutChangedEvent)
    }

    fun disposeNativeView__View() {
        if (jsTruthy(this.touchListenerIsSet)) {
            this.touchListenerIsSet = false
            if (
                jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            ) {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setOnTouchListener"))
                    .setOnTouchListener(null)
            }
        }
        if (jsTruthy(this.layoutChangeListenerIsSet)) {
            this.layoutChangeListenerIsSet = false
            if (
                jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            ) {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("removeOnLayoutChangeListener"))
                    .removeOnLayoutChangeListener(this.layoutChangeListener)
                this.layoutChangeListener = null
            }
        }
        if (jsTruthy(this.insetListenerIsSet)) {
            this.clearInsetListener()
        }
        this._cachedDrawable = null
        this._cachedDrawableInit = false
        jsSet(this, "_hasAppliedContentDescription", false)
        super.disposeNativeView()
    }

    override fun disposeNativeView() {
        if (jsTruthy(this.touchListenerIsSet)) {
            this.touchListenerIsSet = false
            if (
                jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            ) {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setOnTouchListener"))
                    .setOnTouchListener(null)
            }
        }
        if (jsTruthy(this.layoutChangeListenerIsSet)) {
            this.layoutChangeListenerIsSet = false
            if (
                jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            ) {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("removeOnLayoutChangeListener"))
                    .removeOnLayoutChangeListener(this.layoutChangeListener)
                this.layoutChangeListener = null
            }
        }
        if (jsTruthy(this.insetListenerIsSet)) {
            this.clearInsetListener()
        }
        this._cachedDrawable = null
        this._cachedDrawableInit = false
        jsSet(this, "_hasAppliedContentDescription", false)
        super.disposeNativeView()
    }

    open fun setOnTouchListener() {
        if (
            kotlin.run {
                val __v_1 = this.touchListenerIsSet
                if (jsTruthy(__v_1)) __v_1
                else !jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
            } || !this.hasGestureObservers()
        ) {
            return
        }
        Core_ui_core_view_index.initializeTouchListener()
        this.touchListener = kotlin.run {
            val __v_2 = this.touchListener
            if (jsTruthy(__v_2)) __v_2
            else
                jsCastCarried(
                    jsNew(Core_ui_core_view_index.TouchListener, this),
                    android_view_View.OnTouchListener::class.java,
                )
        }
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setOnTouchListener"))
            .setOnTouchListener(this.touchListener)
        this.touchListenerIsSet = true
        if (
            jsTruthy(
                jsJavaGet(
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsObjectRequired()),
                    "setClickable",
                )
            )
        ) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("setClickable"))
                .setClickable(this.isUserInteractionEnabled)
        }
    }

    open fun setOnLayoutChangeListener() {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            val owner: View? = this
            this.layoutChangeListenerIsSet = true
            this.layoutChangeListener = kotlin.run {
                val __v_1 = this.layoutChangeListener
                if (jsTruthy(__v_1)) __v_1
                else
                    object : android_view_View.OnLayoutChangeListener {
                        private val __realm: JSRealm? = JSRealm.current()

                        @AnyThread
                        override fun onLayoutChange(
                            v: android_view_View?,
                            left: Int,
                            top: Int,
                            right: Int,
                            bottom: Int,
                            oldLeft: Int,
                            oldTop: Int,
                            oldRight: Int,
                            oldBottom: Int,
                        ) {
                            jsElsewhere(__realm)?.let {
                                return it.later {
                                    this.onLayoutChange(
                                        v,
                                        left,
                                        top,
                                        right,
                                        bottom,
                                        oldLeft,
                                        oldTop,
                                        oldRight,
                                        oldBottom,
                                    )
                                }
                            }
                            jsReport {
                                jsOnMainThread {
                                    val left: Double = left.toDouble()
                                    val top: Double = top.toDouble()
                                    val right: Double = right.toDouble()
                                    val bottom: Double = bottom.toDouble()
                                    val oldLeft: Double = oldLeft.toDouble()
                                    val oldTop: Double = oldTop.toDouble()
                                    val oldRight: Double = oldRight.toDouble()
                                    val oldBottom: Double = oldBottom.toDouble()
                                    if (
                                        left != oldLeft ||
                                            top != oldTop ||
                                            right != oldRight ||
                                            bottom != oldBottom
                                    ) {
                                        (owner
                                                ?: jsCannotRead("_raiseLayoutChangedEvent"))
                                            ._raiseLayoutChangedEvent()
                                    }
                                }
                            }
                        }
                    }
            }
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("addOnLayoutChangeListener"))
                .addOnLayoutChangeListener(this.layoutChangeListener)
        }
    }

    override fun layoutNativeView(left: Double, top: Double, right: Double, bottom: Double) {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("layout"))
                .layout(
                    left.toLong().toInt(),
                    top.toLong().toInt(),
                    right.toLong().toInt(),
                    bottom.toLong().toInt(),
                )
        }
    }

    override fun requestLayout() {
        super.requestLayout()
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("requestLayout"))
                .requestLayout()
        }
    }

    override fun measure(widthMeasureSpec: Double, heightMeasureSpec: Double) {
        super.measure(widthMeasureSpec, heightMeasureSpec)
        this.onMeasure(widthMeasureSpec, heightMeasureSpec)
    }

    override fun layout(left: Double, top: Double, right: Double, bottom: Double) {
        super.layout(left, top, right, bottom)
        this.onLayout(left, top, right, bottom)
    }

    fun onMeasure__View(widthMeasureSpec: Double, heightMeasureSpec: Double) {
        val view: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (jsTruthy(view)) {
            (view ?: jsCannotRead("measure")).measure(
                widthMeasureSpec.toLong().toInt(),
                heightMeasureSpec.toLong().toInt(),
            )
            this.setMeasuredDimension(
                (view ?: jsCannotRead("getMeasuredWidth")).getMeasuredWidth().toDouble(),
                (view ?: jsCannotRead("getMeasuredHeight")).getMeasuredHeight().toDouble(),
            )
        }
    }

    override fun onMeasure(widthMeasureSpec: Double, heightMeasureSpec: Double) {
        val view: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (jsTruthy(view)) {
            (view ?: jsCannotRead("measure")).measure(
                widthMeasureSpec.toLong().toInt(),
                heightMeasureSpec.toLong().toInt(),
            )
            this.setMeasuredDimension(
                (view ?: jsCannotRead("getMeasuredWidth")).getMeasuredWidth().toDouble(),
                (view ?: jsCannotRead("getMeasuredHeight")).getMeasuredHeight().toDouble(),
            )
        }
    }

    fun onLayout__View(left: Double, top: Double, right: Double, bottom: Double) {
        val view: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (jsTruthy(view)) {
            this.layoutNativeView(left, top, right, bottom)
        }
    }

    override fun onLayout(left: Double, top: Double, right: Double, bottom: Double) {
        val view: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        if (jsTruthy(view)) {
            this.layoutNativeView(left, top, right, bottom)
        }
    }

    override fun _getCurrentLayoutBounds(): Position? {
        if (
            (jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java)) &&
                !jsTruthy(this.isCollapsed))
        ) {
            return Position(
                top =
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getTop"))
                        .getTop()
                        .toDouble(),
                right =
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getRight"))
                        .getRight()
                        .toDouble(),
                bottom =
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getBottom"))
                        .getBottom()
                        .toDouble(),
                left =
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getLeft"))
                        .getLeft()
                        .toDouble(),
                jsOrder = listOf("left", "top", "right", "bottom"),
            )
        } else {
            return Position(
                top = 0.0,
                right = 0.0,
                bottom = 0.0,
                left = 0.0,
                jsOrder = listOf("left", "top", "right", "bottom"),
            )
        }
    }

    override fun getMeasuredWidth(): Double {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("getMeasuredWidth"))
                .getMeasuredWidth()
                .toDouble()
        }
        return super.getMeasuredWidth()
    }

    override fun getMeasuredHeight(): Double {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("getMeasuredHeight"))
                .getMeasuredHeight()
                .toDouble()
        }
        return super.getMeasuredHeight()
    }

    fun focus__View(): Boolean {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("requestFocus"))
                .requestFocus()
        }
        return false
    }

    override fun focus(): Boolean {
        if (
            jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java))
        ) {
            return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("requestFocus"))
                .requestFocus()
        }
        return false
    }

    override fun _setDefaultPaddings(insets: Any?) {
        val insets: Rect? = if (insets is Rect) insets else jsCastReadingFields(insets, Rect::class.java)
        if (insets != null) {
            this._defaultPaddingTop = insets.top.toDouble()
            this._defaultPaddingRight = insets.right.toDouble()
            this._defaultPaddingBottom = insets.bottom.toDouble()
            this._defaultPaddingLeft = insets.left.toDouble()
        } else {
            this._defaultPaddingTop = 0.0
            this._defaultPaddingRight = 0.0
            this._defaultPaddingBottom = 0.0
            this._defaultPaddingLeft = 0.0
        }
    }

    override fun getLocationInWindow(): Point? {
        if (
            !jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java)) ||
                !jsTruthy(
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getWindowToken"))
                        .getWindowToken()
                )
        ) {
            return null
        }
        val nativeArray: Any? = jsArrayCreate("int", 2.0)
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getLocationInWindow"))
            .getLocationInWindow((toJavaValue(nativeArray, IntArray::class.java) as IntArray?))
        return Point(
            x =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsConvertedNumberOrZero(jsGet(nativeArray, js(0.0)))
                ),
            y =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsConvertedNumberOrZero(jsGet(nativeArray, js(1.0)))
                ),
        )
    }

    override fun getLocationOnScreen(): Point? {
        if (
            !jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java)) ||
                !jsTruthy(
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getWindowToken"))
                        .getWindowToken()
                )
        ) {
            return null
        }
        val nativeArray: Any? = jsArrayCreate("int", 2.0)
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getLocationOnScreen"))
            .getLocationOnScreen((toJavaValue(nativeArray, IntArray::class.java) as IntArray?))
        return Point(
            x =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsConvertedNumberOrZero(jsGet(nativeArray, js(0.0)))
                ),
            y =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsConvertedNumberOrZero(jsGet(nativeArray, js(1.0)))
                ),
        )
    }

    override fun getLocationRelativeTo(otherView: ViewCommon?): Point? {
        if (
            !jsTruthy(jsCast(this.nativeViewProtected, android_view_View::class.java)) ||
                !jsTruthy(
                    (jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getWindowToken"))
                        .getWindowToken()
                ) ||
                !jsTruthy(otherView) ||
                !jsTruthy((otherView ?: jsCannotRead("nativeViewProtected")).nativeViewProtected) ||
                !jsTruthy(
                    jsCallMethod(
                        (otherView ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                        "getWindowToken",
                    )
                ) ||
                !jsStrictEquals(
                    ((jsCast(this.nativeViewProtected, android_view_View::class.java)
                            ?: jsCannotRead("getWindowToken"))
                        .getWindowToken() ?: JSNull),
                    jsCallMethod(
                        (otherView ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
                        "getWindowToken",
                    ),
                )
        ) {
            return null
        }
        val myArray: Any? = jsArrayCreate("int", 2.0)
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getLocationOnScreen"))
            .getLocationOnScreen((toJavaValue(myArray, IntArray::class.java) as IntArray?))
        val otherArray: Any? = jsArrayCreate("int", 2.0)
        jsCallMethod(
            (otherView ?: jsCannotRead("nativeViewProtected")).nativeViewProtected,
            "getLocationOnScreen",
            otherArray,
        )
        return Point(
            x =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsSubtractThrowing(jsGet(myArray, js(0.0)), jsGet(otherArray, js(0.0)))
                ),
            y =
                org.nativescript.kit.layout.toDeviceIndependentPixels(
                    jsSubtractThrowing(jsGet(myArray, js(1.0)), jsGet(otherArray, js(1.0)))
                ),
        )
    }

    override fun _showNativeModalView(parent: ViewCommon?, options: Any?) {
        if (
            Core_application_helpers_common.isAppInBackground() &&
                !(((parent as ViewCommon?) ?: jsCannotRead("isLoaded")).isLoaded)
        ) {
            lateinit var onLoaded: () -> Unit
            onLoaded = {
                ((parent as ViewCommon?) ?: jsCannotRead("off")).off(
                    "loaded",
                    onLoaded.let { __f ->
                        jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() }
                    },
                )
                this._showNativeModalView((parent as ViewCommon?), options)
            }
            ((parent as ViewCommon?) ?: jsCannotRead("on")).on(
                "loaded",
                onLoaded.let { __f -> jsAdapt1<EventData, Unit>(__f) { __a0: EventData -> __f() } },
            )
            return
        }
        super._showNativeModalView((parent as ViewCommon?), options)
        Core_ui_core_view_index.initializeDialogFragment()
        val df: androidx_fragment_app_DialogFragment =
            jsCastCarried(
                jsNew(Core_ui_core_view_index.DialogFragment),
                androidx_fragment_app_DialogFragment::class.java,
            )
        val args: Bundle = Bundle()
        args.putInt(
            Core_ui_core_view_index.DOMID,
            (this._domId ?: Double.NaN).toLong().toInt(),
        )
        df.setArguments(args)
        var cancelable: Boolean = true
        var windowSoftInputMode: Double? = null
        if (jsTruthy(jsGet(options, "android"))) {
            if (
                !jsStrictEquals(jsGet(jsGet((options), "android"), "cancelable"), null)
            ) {
                cancelable =
                    jsTruthy(jsGet(jsGet((options), "android"), "cancelable"))
                jsLog(
                    "ShowModalOptions.android.cancelable is deprecated. Use ShowModalOptions.cancelable instead."
                )
            }
            windowSoftInputMode =
                jsConvertedNumberOrNull(jsGet(jsGet((options), "android"), "windowSoftInputMode"))
        }
        cancelable =
            (if (jsConvertedBooleanOrNull(jsGet(options, "cancelable")) != null)
                jsTruthy(jsConvertedBooleanOrNull(jsGet(options, "cancelable")))
            else cancelable)
        val dialogOptions: Any? =
            jsObjectOf(
                "owner" to this,
                "fullscreen" to jsTruthy(jsConvertedBooleanOrNull(jsGet(options, "fullscreen"))),
                "animated" to jsTruthy(jsConvertedBooleanOrNull(jsGet(options, "animated"))),
                "stretched" to jsTruthy(jsConvertedBooleanOrNull(jsGet(options, "stretched"))),
                "cancelable" to cancelable,
                "windowSoftInputMode" to windowSoftInputMode,
                "shownCallback" to
                    {
                        this._raiseShownModallyEvent()
                    },
                "dismissCallback" to
                    {
                        this.closeModal(JSArray<Any?>())
                    },
            )
        Core_ui_core_view_index.saveModal(dialogOptions)
        this._dialogFragment = df
        this._raiseShowingModallyEvent()
        (this._dialogFragment ?: jsCannotRead("show")).show(
            ((((parent as View?) ?: jsCannotRead("_getRootFragmentManager"))
                ._getRootFragmentManager() ?: jsObjectRequired())
                ?: jsUncheckedNull<FragmentManager>()),
            js(((this._domId ?: Double.NaN) ?: jsCannotRead("toString"))),
        )
    }

    @Suppress("DEPRECATION")
    override fun _hideNativeModalView(parent: ViewCommon?, whenClosedCallback: () -> Unit) {
        if (jsTruthy(this._dialogFragment)) {
            val manager: FragmentManager? =
                (this._dialogFragment ?: jsCannotRead("getFragmentManager")).getFragmentManager()
            if (jsTruthy(manager)) {
                (this._dialogFragment ?: jsCannotRead("dismissAllowingStateLoss"))
                    .dismissAllowingStateLoss()
            }
        }
        this._dialogFragment = null
        whenClosedCallback()
    }

    private fun __symbol_isEnabledProperty_setNative__own(value: Boolean) {
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setEnabled"))
            .setEnabled(value)
    }

    open fun __symbol_isEnabledProperty_setNative(value: Boolean) =
        __symbol_isEnabledProperty_setNative__own(value)

    private fun __symbol_originXProperty_getDefault__own(): Double {
        return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getPivotX"))
            .getPivotX()
            .toDouble()
    }

    open fun __symbol_originXProperty_getDefault(): Double =
        __symbol_originXProperty_getDefault__own()

    private fun __symbol_originXProperty_setNative__own(value: Double) {
        OriginPoint.setX(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            value.toFloat(),
        )
    }

    open fun __symbol_originXProperty_setNative(value: Double) =
        __symbol_originXProperty_setNative__own(value)

    private fun __symbol_originYProperty_getDefault__own(): Double {
        return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getPivotY"))
            .getPivotY()
            .toDouble()
    }

    open fun __symbol_originYProperty_getDefault(): Double =
        __symbol_originYProperty_getDefault__own()

    private fun __symbol_originYProperty_setNative__own(value: Double) {
        OriginPoint.setY(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            value.toFloat(),
        )
    }

    open fun __symbol_originYProperty_setNative(value: Double) =
        __symbol_originYProperty_setNative__own(value)

    private fun __symbol_isUserInteractionEnabledProperty_setNative__own(value: Boolean) {
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setClickable"))
            .setClickable(value)
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setFocusable"))
            .setFocusable(value)
    }

    open fun __symbol_isUserInteractionEnabledProperty_setNative(value: Boolean) =
        __symbol_isUserInteractionEnabledProperty_setNative__own(value)

    private fun __symbol_hiddenProperty_getDefault__own(): Boolean {
        return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getVisibility"))
            .getVisibility()
            .toDouble() == android_view_View.GONE.toDouble()
    }

    open fun __symbol_hiddenProperty_getDefault(): Boolean =
        __symbol_hiddenProperty_getDefault__own()

    private fun __symbol_hiddenProperty_setNative__own(value: Boolean) {
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setVisibility"))
            .setVisibility(
                (if (value) android_view_View.GONE.toDouble()
                    else android_view_View.VISIBLE.toDouble())
                    .toLong()
                    .toInt()
            )
    }

    open fun __symbol_hiddenProperty_setNative(value: Boolean) =
        __symbol_hiddenProperty_setNative__own(value)

    private fun __symbol_visibilityProperty_getDefault__own(): String {
        val nativeVisibility: Double =
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("getVisibility"))
                .getVisibility()
                .toDouble()
        when (nativeVisibility) {
            android_view_View.VISIBLE.toDouble() -> {
                return "visible"
            }
            android_view_View.INVISIBLE.toDouble() -> {
                return "hidden"
            }
            android_view_View.GONE.toDouble() -> {
                return "collapse"
            }
            else -> {
                throw JSException(
                    JSError(
                        "Unsupported android.view.View visibility: ${js(nativeVisibility)}. Currently supported values are android.view.View.VISIBLE, android.view.View.INVISIBLE, android.view.View.GONE."
                    )
                )
            }
        }
    }

    open fun __symbol_visibilityProperty_getDefault(): String =
        __symbol_visibilityProperty_getDefault__own()

    private fun __symbol_visibilityProperty_setNative__own(value: String?) {
        when ((value ?: "undefined")) {
            "visible" -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setVisibility"))
                    .setVisibility(android_view_View.VISIBLE)
            }
            "hidden" -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setVisibility"))
                    .setVisibility(android_view_View.INVISIBLE)
            }
            "collapse" -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setVisibility"))
                    .setVisibility(android_view_View.GONE)
            }
            else -> {
                throw JSException(
                    JSError(
                        "Invalid visibility value: ${jsToString((value ?: "undefined"))}. Valid values are: visible, hidden, collapse."
                    )
                )
            }
        }
    }

    open fun __symbol_visibilityProperty_setNative(value: String?) =
        __symbol_visibilityProperty_setNative__own(value)

    private fun __symbol_opacityProperty_getDefault__own(): Double {
        return (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("getAlpha"))
            .getAlpha()
            .toDouble()
    }

    open fun __symbol_opacityProperty_getDefault(): Double =
        __symbol_opacityProperty_getDefault__own()

    private fun __symbol_opacityProperty_setNative__own(value: Double) {
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setAlpha"))
            .setAlpha(jsToNumber(value).toFloat())
    }

    open fun __symbol_opacityProperty_setNative(value: Double) =
        __symbol_opacityProperty_setNative__own(value)

    private fun __symbol_accessibilityRoleProperty_setNative__own(value: String?) {
        this.accessibilityRole = (value ?: "undefined")
        Core_application_helpers_common.updateA11yPropertiesCallback(this)
        if (Core_utils_constants.SDK_VERSION >= 28.0) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?.setAccessibilityHeading(value == AccessibilityRole.Header) ?: jsObjectRequired())
        }
    }

    open fun __symbol_accessibilityRoleProperty_setNative(value: String?) =
        __symbol_accessibilityRoleProperty_setNative__own(value)

    private fun __symbol_accessibilityLiveRegionProperty_setNative__own(value: String?) {
        when ((value ?: "undefined")) {
            AccessibilityLiveRegion.Assertive -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setAccessibilityLiveRegion"))
                    .setAccessibilityLiveRegion(
                        android_view_View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
                    )
            }
            AccessibilityLiveRegion.Polite -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setAccessibilityLiveRegion"))
                    .setAccessibilityLiveRegion(android_view_View.ACCESSIBILITY_LIVE_REGION_POLITE)
            }
            else -> {
                (jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsCannotRead("setAccessibilityLiveRegion"))
                    .setAccessibilityLiveRegion(android_view_View.ACCESSIBILITY_LIVE_REGION_NONE)
            }
        }
    }

    open fun __symbol_accessibilityLiveRegionProperty_setNative(value: String?) =
        __symbol_accessibilityLiveRegionProperty_setNative__own(value)

    private fun __symbol_accessibilityStateProperty_setNative__own(value: String?) {
        this.accessibilityState = (value ?: "undefined")
        Core_application_helpers_common.updateA11yPropertiesCallback(this)
    }

    open fun __symbol_accessibilityStateProperty_setNative(value: String?) =
        __symbol_accessibilityStateProperty_setNative__own(value)

    private fun __symbol_horizontalAlignmentProperty_getDefault__own(): String {
        return org_nativescript_widgets_ViewHelper.getHorizontalAlignment(
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        )
    }

    open fun __symbol_horizontalAlignmentProperty_getDefault(): String =
        __symbol_horizontalAlignmentProperty_getDefault__own()

    private fun __symbol_horizontalAlignmentProperty_setNative__own(value: String?) {
        val nativeView: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        val lp: Any? = kotlin.run {
            val __v_1: Any? =
                ((nativeView ?: jsCannotRead("getLayoutParams")).getLayoutParams() ?: JSNull)
            if (jsTruthy(__v_1)) __v_1 else CommonLayoutParams()
        }
        val gravity: Any? = jsGet(lp, "gravity")
        val weight: Any? = jsGet(lp, "weight")
        if (!jsIsNullish(gravity)) {
            when ((value ?: "undefined")) {
                "start" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            ((if (
                                this.direction == org.nativescript.kit.CoreTypes.LayoutDirection.rtl
                            )
                                Core_ui_core_view_index.GRAVITY_RIGHT
                            else Core_ui_core_view_index.GRAVITY_LEFT)),
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -2.0)
                    }
                }
                "left" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_LEFT,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -2.0)
                    }
                }
                "center" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_CENTER_HORIZONTAL,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -2.0)
                    }
                }
                "right" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_RIGHT,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -2.0)
                    }
                }
                "end" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            ((if (
                                this.direction == org.nativescript.kit.CoreTypes.LayoutDirection.rtl
                            )
                                Core_ui_core_view_index.GRAVITY_LEFT
                            else Core_ui_core_view_index.GRAVITY_RIGHT)),
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -2.0)
                    }
                }
                "stretch" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_FILL_HORIZONTAL,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.VERTICAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(weight, 0.0)) {
                        jsSet(lp, "weight", -1.0)
                    }
                }
            }
            (nativeView ?: jsCannotRead("setLayoutParams")).setLayoutParams(
                (lp as ViewGroup.LayoutParams?)
            )
        }
    }

    open fun __symbol_horizontalAlignmentProperty_setNative(value: String?) =
        __symbol_horizontalAlignmentProperty_setNative__own(value)

    private fun __symbol_verticalAlignmentProperty_getDefault__own(): String {
        return org_nativescript_widgets_ViewHelper.getVerticalAlignment(
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        )
    }

    open fun __symbol_verticalAlignmentProperty_getDefault(): String =
        __symbol_verticalAlignmentProperty_getDefault__own()

    private fun __symbol_verticalAlignmentProperty_setNative__own(value: String?) {
        val nativeView: android_view_View =
            jsCast(this.nativeViewProtected, android_view_View::class.java) ?: return
        val lp: ViewGroup.LayoutParams = nativeView.layoutParams ?: CommonLayoutParams()
        if (lp is CommonLayoutParams) {
            val vMask = lp.gravity and Core_ui_core_view_index.HORIZONTAL_GRAVITY_MASK.toInt()
            when (value ?: "undefined") {
                "top" -> {
                    lp.gravity = Core_ui_core_view_index.GRAVITY_TOP.toInt() or vMask
                    if (lp.height < 0) lp.height = -2
                }
                "middle" -> {
                    lp.gravity = Core_ui_core_view_index.GRAVITY_CENTER_VERTICAL.toInt() or vMask
                    if (lp.height < 0) lp.height = -2
                }
                "bottom" -> {
                    lp.gravity = Core_ui_core_view_index.GRAVITY_BOTTOM.toInt() or vMask
                    if (lp.height < 0) lp.height = -2
                }
                "stretch" -> {
                    lp.gravity = Core_ui_core_view_index.GRAVITY_FILL_VERTICAL.toInt() or vMask
                    if (lp.height < 0) lp.height = -1
                }
            }
            nativeView.layoutParams = lp
            return
        }
        val gravity: Any? = jsGet(lp, "gravity")
        val height: Any? = jsGet(lp, "height")
        if (!jsStrictEquals(gravity, null)) {
            when ((value ?: "undefined")) {
                "top" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_TOP,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.HORIZONTAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(height, 0.0)) {
                        jsSet(lp, "height", -2.0)
                    }
                }
                "middle" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_CENTER_VERTICAL,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.HORIZONTAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(height, 0.0)) {
                        jsSet(lp, "height", -2.0)
                    }
                }
                "bottom" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_BOTTOM,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.HORIZONTAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(height, 0.0)) {
                        jsSet(lp, "height", -2.0)
                    }
                }
                "stretch" -> {
                    jsSet(
                        lp,
                        "gravity",
                        jsBitOr(
                            Core_ui_core_view_index.GRAVITY_FILL_VERTICAL,
                            (jsBitAndThrowing(
                                gravity,
                                Core_ui_core_view_index.HORIZONTAL_GRAVITY_MASK,
                            )),
                        ),
                    )
                    if (jsLessThrowing(height, 0.0)) {
                        jsSet(lp, "height", -1.0)
                    }
                }
            }
            nativeView.layoutParams = lp
        }
    }

    open fun __symbol_verticalAlignmentProperty_setNative(value: String?) =
        __symbol_verticalAlignmentProperty_setNative__own(value)

    private fun __symbol_statusBarStyleProperty_getDefault__own(): String {
        return (this.style ?: jsCannotRead("statusBarStyle")).statusBarStyle
    }

    open fun __symbol_statusBarStyleProperty_getDefault(): String =
        __symbol_statusBarStyleProperty_getDefault__own()

    private fun __symbol_statusBarStyleProperty_setNative__own(value: Any?) {
        this.updateStatusBarStyle(jsConvertedStringOrNull(value))
    }

    open fun __symbol_statusBarStyleProperty_setNative(value: Any?) =
        __symbol_statusBarStyleProperty_setNative__own(value)

    @Suppress("DEPRECATION")
    override fun updateStatusBarStyle(value: String?) {
        val value: Any? = value
        if (Core_utils_constants.SDK_VERSION < 21.0) {
            return
        }
        val window: Window? = this.getClosestWindow()
        (window ?: jsCannotRead("clearFlags")).clearFlags(
            WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS
        )
        (window ?: jsCannotRead("addFlags")).addFlags(
            WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS
        )
        val decorView: android_view_View? =
            (window ?: jsCannotRead("getDecorView")).getDecorView()
        if (Core_utils_constants.SDK_VERSION >= 30.0) {
            val controller: WindowInsetsController? =
                jsCastCarried(
                    jsCallOptional(
                        jsJavaGet((window ?: jsObjectRequired()), "getInsetsController")
                    ),
                    WindowInsetsController::class.java,
                )
            if (jsTruthy(controller)) {
                val APPEARANCE_LIGHT_STATUS_BARS: Double =
                    (WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS.toDouble() ?: Double.NaN)
                if (jsTypeof(value) == "string") {
                    (this.style ?: jsCannotSet("statusBarStyle")).statusBarStyle =
                        jsConvertedString(value)
                    if (jsStrictEquals(value, "light")) {
                        (controller ?: jsCannotRead("setSystemBarsAppearance"))
                            .setSystemBarsAppearance(
                                0,
                                APPEARANCE_LIGHT_STATUS_BARS.toLong().toInt(),
                            )
                    } else {
                        (controller ?: jsCannotRead("setSystemBarsAppearance"))
                            .setSystemBarsAppearance(
                                APPEARANCE_LIGHT_STATUS_BARS.toLong().toInt(),
                                APPEARANCE_LIGHT_STATUS_BARS.toLong().toInt(),
                            )
                    }
                } else {
                    if (jsConvertedNumberOrNull(jsGet(value, "color")) != null) {
                        (window ?: jsCannotRead("setStatusBarColor"))
                            .setStatusBarColor(
                                jsConvertedNumberOrZero(jsGet(value, "color")).toLong().toInt()
                            )
                    }
                }
            }
            return
        }
        if (Core_utils_constants.SDK_VERSION >= 23.0) {
            if (jsTypeof(value) == "string") {
                (this.style ?: jsCannotSet("statusBarStyle")).statusBarStyle =
                    jsConvertedString(value)
                var flags: Double =
                    (decorView ?: jsCannotRead("getSystemUiVisibility"))
                        .getSystemUiVisibility()
                        .toDouble()
                if (jsStrictEquals(value, "light")) {
                    flags =
                        jsBitOr(flags, android_view_View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.toDouble())
                    (decorView ?: jsCannotRead("setSystemUiVisibility"))
                        .setSystemUiVisibility(flags.toLong().toInt())
                } else {
                    flags =
                        jsBitAnd(
                            flags,
                            jsBitNot(android_view_View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.toDouble()),
                        )
                    (decorView ?: jsCannotRead("setSystemUiVisibility"))
                        .setSystemUiVisibility(flags.toLong().toInt())
                }
            } else {
                if (jsConvertedNumberOrNull(jsGet(value, "color")) != null) {
                    (window ?: jsCannotRead("setStatusBarColor")).setStatusBarColor(
                        jsConvertedNumberOrZero(jsGet(value, "color")).toLong().toInt()
                    )
                }
                if (
                    jsConvertedNumberOrNull(jsGet(value, "systemUiVisibility")) != null
                ) {
                    val merged: Double =
                        jsBitOr(
                            (jsBitAnd(
                                (decorView ?: jsCannotRead("getSystemUiVisibility"))
                                    .getSystemUiVisibility()
                                    .toDouble(),
                                jsBitNot(
                                    android_view_View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.toDouble()
                                ),
                            )),
                            (jsBitAnd(
                                jsConvertedNumberOrZero(jsGet(value, "systemUiVisibility")),
                                android_view_View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR.toDouble(),
                            )),
                        )
                    (decorView ?: jsCannotRead("setSystemUiVisibility"))
                        .setSystemUiVisibility(merged.toLong().toInt())
                }
            }
            return
        }
        if (
            jsTypeof(value) == "object" && jsConvertedNumberOrNull(jsGet(value, "color")) != null
        ) {
            (window ?: jsCannotRead("setStatusBarColor")).setStatusBarColor(
                jsConvertedNumberOrZero(jsGet(value, "color")).toLong().toInt()
            )
        }
    }

    override fun getClosestWindow(): Window? {
        val dialog: Dialog? =
            (Core_utils_native_helper_for_android.getClosestDialogFragment(this)?.getDialog()
                ?: jsObjectRequired())
        return jsCast(
            (if (jsTruthy(dialog)) ((dialog ?: jsCannotRead("getWindow")).getWindow() ?: JSNull)
            else jsCallMethod(this._context, "getWindow")),
            Window::class.java,
        )
    }

    override fun setAccessibilityIdentifier_(view: Any?, value: String?) {
        val value: Any? = value
        val id: Double =
            Core_utils_native_helper.android.resources.getId(":id/nativescript_accessibility_id")
        if (jsTruthy(id)) {
            jsCallMethod(view, "setTag", id, value)
            jsCallMethod(view, "setTag", value)
        }
        if ((!this.testID.isNullOrEmpty() && !jsStrictEquals(this.testID, value))) {
            this.testID = jsConvertedStringOrEmpty(value)
        }
        if (!jsStrictEquals(this.accessibilityIdentifier, value)) {
            this.accessibilityIdentifier = jsConvertedStringOrEmpty(value)
        }
        if (!jsIsNullish(value)) {
            Core_application_helpers_common.updateA11yPropertiesCallback(this)
        }
    }

    private fun __symbol_directionProperty_setNative__own(value: String?) {
        val nativeView: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        when ((value ?: "undefined")) {
            org.nativescript.kit.CoreTypes.LayoutDirection.ltr -> {
                (nativeView ?: jsCannotRead("setLayoutDirection")).setLayoutDirection(
                    android_view_View.LAYOUT_DIRECTION_LTR
                )
            }
            org.nativescript.kit.CoreTypes.LayoutDirection.rtl -> {
                (nativeView ?: jsCannotRead("setLayoutDirection")).setLayoutDirection(
                    android_view_View.LAYOUT_DIRECTION_RTL
                )
            }
            else -> {
                (nativeView ?: jsCannotRead("setLayoutDirection")).setLayoutDirection(
                    android_view_View.LAYOUT_DIRECTION_LOCALE
                )
            }
        }
    }

    open fun __symbol_directionProperty_setNative(value: String?) =
        __symbol_directionProperty_setNative__own(value)

    private fun __symbol_testIDProperty_setNative__own(value: String?) {
        this.setAccessibilityIdentifier_(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            value,
        )
    }

    open fun __symbol_testIDProperty_setNative(value: String?) =
        __symbol_testIDProperty_setNative__own(value)

    private fun __symbol_accessibilityEnabledProperty_setNative__own(value: Boolean) {
        (jsCast(this.nativeViewProtected, android_view_View::class.java)
                ?: jsCannotRead("setFocusable"))
            .setFocusable(value)
        Core_application_helpers_common.updateA11yPropertiesCallback(this)
    }

    open fun __symbol_accessibilityEnabledProperty_setNative(value: Boolean) =
        __symbol_accessibilityEnabledProperty_setNative__own(value)

    private fun __symbol_accessibilityIdentifierProperty_setNative__own(value: String?) {
        this.setAccessibilityIdentifier_(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            value,
        )
    }

    open fun __symbol_accessibilityIdentifierProperty_setNative(value: String?) =
        __symbol_accessibilityIdentifierProperty_setNative__own(value)

    private fun __symbol_accessibilityValueProperty_setNative__own(value: String?) {
        this._androidContentDescriptionUpdated = true
        Core_application_helpers.updateContentDescription(this)
    }

    open fun __symbol_accessibilityValueProperty_setNative(value: String?) =
        __symbol_accessibilityValueProperty_setNative__own(value)

    private fun __symbol_accessibilityLabelProperty_setNative__own(value: String?) {
        this._androidContentDescriptionUpdated = true
        Core_application_helpers.updateContentDescription(this)
    }

    open fun __symbol_accessibilityLabelProperty_setNative(value: String?) =
        __symbol_accessibilityLabelProperty_setNative__own(value)

    private fun __symbol_accessibilityHintProperty_setNative__own(value: String?) {
        this._androidContentDescriptionUpdated = true
        Core_application_helpers.updateContentDescription(this)
    }

    open fun __symbol_accessibilityHintProperty_setNative(value: String?) =
        __symbol_accessibilityHintProperty_setNative__own(value)

    private fun __symbol_accessibilityHiddenProperty_setNative__own(value: Boolean) {
        if (value) {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("setImportantForAccessibility"))
                .setImportantForAccessibility(
                    android_view_View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                )
        } else {
            (jsCast(this.nativeViewProtected, android_view_View::class.java)
                    ?: jsCannotRead("setImportantForAccessibility"))
                .setImportantForAccessibility(android_view_View.IMPORTANT_FOR_ACCESSIBILITY_YES)
        }
    }

    open fun __symbol_accessibilityHiddenProperty_setNative(value: Boolean) =
        __symbol_accessibilityHiddenProperty_setNative__own(value)

    private fun __symbol_accessibilityMediaSessionProperty_setNative__own(value: String?) {
        Core_application_helpers_common.updateA11yPropertiesCallback(this)
    }

    open fun __symbol_accessibilityMediaSessionProperty_setNative(value: String?) =
        __symbol_accessibilityMediaSessionProperty_setNative__own(value)

    private fun __symbol_androidElevationProperty_getDefault__own(): Double {
        return this.getDefaultElevation()
    }

    open fun __symbol_androidElevationProperty_getDefault(): Double =
        __symbol_androidElevationProperty_getDefault__own()

    private fun __symbol_androidElevationProperty_setNative__own(value: Double) {
        if (Core_utils_constants.SDK_VERSION < 21.0) {
            return
        }
        this.refreshStateListAnimator()
    }

    open fun __symbol_androidElevationProperty_setNative(value: Double) =
        __symbol_androidElevationProperty_setNative__own(value)

    private fun __symbol_androidDynamicElevationOffsetProperty_getDefault__own(): Double {
        return this.getDefaultDynamicElevationOffset()
    }

    open fun __symbol_androidDynamicElevationOffsetProperty_getDefault(): Double =
        __symbol_androidDynamicElevationOffsetProperty_getDefault__own()

    private fun __symbol_androidDynamicElevationOffsetProperty_setNative__own(value: Double) {
        if (Core_utils_constants.SDK_VERSION < 21.0) {
            return
        }
        this.refreshStateListAnimator()
    }

    open fun __symbol_androidDynamicElevationOffsetProperty_setNative(value: Double) =
        __symbol_androidDynamicElevationOffsetProperty_setNative__own(value)

    fun getDefaultElevation__View(): Double {
        if (Core_utils_constants.SDK_VERSION < 21.0) {
            return 0.0
        }
        return org.nativescript.kit.layout.toDeviceIndependentPixels(
            jsConvertedNumberOrZero(
                jsCallMethod(
                    ((jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsObjectRequired())),
                    "getElevation",
                )
            )
        )
    }

    open fun getDefaultElevation(): Double {
        if (Core_utils_constants.SDK_VERSION < 21.0) {
            return 0.0
        }
        return org.nativescript.kit.layout.toDeviceIndependentPixels(
            jsConvertedNumberOrZero(
                jsCallMethod(
                    ((jsCast(this.nativeViewProtected, android_view_View::class.java)
                        ?: jsObjectRequired())),
                    "getElevation",
                )
            )
        )
    }

    fun getDefaultDynamicElevationOffset__View(): Double {
        return 0.0
    }

    open fun getDefaultDynamicElevationOffset(): Double {
        return 0.0
    }

    open fun refreshStateListAnimator() {
        val nativeView: Any? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        val duration: Double =
            jsDivideThrowing(
                jsCallMethod(
                    jsCallMethod(jsCallMethod(nativeView, "getContext"), "getResources"),
                    "getInteger",
                    Core_ui_core_view_index.shortAnimTime,
                ),
                2.0,
            )
        var elevation: Double = this.androidElevation
        elevation = org.nativescript.kit.layout.toDevicePixels(elevation)
        val z: Double = org.nativescript.kit.layout.toDevicePixels(0.0)
        var pressedZ: Double = this.androidDynamicElevationOffset
        pressedZ = org.nativescript.kit.layout.toDevicePixels(pressedZ)
        val pressedSet: AnimatorSet = AnimatorSet()
        pressedSet.playTogether(
            jsAs<MutableCollection<Animator>?>(
                Arrays.asList(
                    *(arrayOf<Any>(
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "translationZ",
                                *floatArrayOf(pressedZ.toFloat()),
                            )
                            .setDuration(duration.toLong()),
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "elevation",
                                *floatArrayOf(elevation.toFloat()),
                            )
                            .setDuration(0L),
                    ))
                )
            )
        )
        val notPressedSet: AnimatorSet = AnimatorSet()
        notPressedSet.playTogether(
            jsAs<MutableCollection<Animator>?>(
                Arrays.asList(
                    *(arrayOf<Any>(
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "translationZ",
                                *floatArrayOf(z.toFloat()),
                            )
                            .setDuration(duration.toLong()),
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "elevation",
                                *floatArrayOf(elevation.toFloat()),
                            )
                            .setDuration(0L),
                    ))
                )
            )
        )
        val defaultSet: AnimatorSet = AnimatorSet()
        defaultSet.playTogether(
            jsAs<MutableCollection<Animator>?>(
                Arrays.asList(
                    *(arrayOf<Any>(
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "translationZ",
                                *floatArrayOf(0f),
                            )
                            .setDuration(0L),
                        ObjectAnimator.ofFloat(
                                ((nativeView as Any?) as Any?),
                                "elevation",
                                *floatArrayOf(0f),
                            )
                            .setDuration(0L),
                    ))
                )
            )
        )
        val stateListAnimator: Any? = StateListAnimator()
        jsCallMethod(
            stateListAnimator,
            "addState",
            jsArrayOf<Any?>(
                Core_ui_core_view_index.statePressed,
                Core_ui_core_view_index.stateEnabled,
            ),
            pressedSet,
        )
        jsCallMethod(
            stateListAnimator,
            "addState",
            jsArrayOf<Any?>(Core_ui_core_view_index.stateEnabled),
            notPressedSet,
        )
        jsCallMethod(stateListAnimator, "addState", JSArray<Any?>(), defaultSet)
        val currentAnimator: Any? = jsCallMethod(nativeView, "getStateListAnimator")
        if (jsTruthy(currentAnimator)) {
            jsCallMethod(currentAnimator, "jumpToCurrentState")
        }
        jsCallMethod(nativeView, "setStateListAnimator", stateListAnimator)
    }

    private fun __symbol_rotateProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setRotate(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value).toFloat(),
        )
    }

    open fun __symbol_rotateProperty_setNative(value: Double) =
        __symbol_rotateProperty_setNative__own(value)

    private fun __symbol_rotateXProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setRotateX(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value).toFloat(),
        )
    }

    open fun __symbol_rotateXProperty_setNative(value: Double) =
        __symbol_rotateXProperty_setNative__own(value)

    private fun __symbol_rotateYProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setRotateY(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value).toFloat(),
        )
    }

    open fun __symbol_rotateYProperty_setNative(value: Double) =
        __symbol_rotateYProperty_setNative__own(value)

    private fun __symbol_perspectiveProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setPerspective(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value * (Screen.mainScreen ?: jsCannotRead("scale")).scale).toFloat(),
        )
    }

    open fun __symbol_perspectiveProperty_setNative(value: Double) =
        __symbol_perspectiveProperty_setNative__own(value)

    private fun __symbol_scaleXProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setScaleX(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value).toFloat(),
        )
    }

    open fun __symbol_scaleXProperty_setNative(value: Double) =
        __symbol_scaleXProperty_setNative__own(value)

    private fun __symbol_scaleYProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setScaleY(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            jsToNumber(value).toFloat(),
        )
    }

    open fun __symbol_scaleYProperty_setNative(value: Double) =
        __symbol_scaleYProperty_setNative__own(value)

    private fun __symbol_translateXProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setTranslateX(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            org.nativescript.kit.layout.toDevicePixels(value).toFloat(),
        )
    }

    open fun __symbol_translateXProperty_setNative(value: Double) =
        __symbol_translateXProperty_setNative__own(value)

    private fun __symbol_translateYProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setTranslateY(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            org.nativescript.kit.layout.toDevicePixels(value).toFloat(),
        )
    }

    open fun __symbol_translateYProperty_setNative(value: Double) =
        __symbol_translateYProperty_setNative__own(value)

    private fun __symbol_zIndexProperty_getDefault__own(): Double {
        return 0.0
    }

    open fun __symbol_zIndexProperty_getDefault(): Double =
        __symbol_zIndexProperty_getDefault__own()

    private fun __symbol_zIndexProperty_setNative__own(value: Double) {
        org_nativescript_widgets_ViewHelper.setZIndex(
            jsCast(this.nativeViewProtected, android_view_View::class.java),
            value.toFloat(),
        )
    }

    open fun __symbol_zIndexProperty_setNative(value: Double) =
        __symbol_zIndexProperty_setNative__own(value)

    private fun __symbol_backgroundInternalProperty_getDefault__own(): Drawable? {
        val nativeView: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        return AndroidHelper.getCopyOrDrawable(
            (nativeView ?: jsCannotRead("getBackground")).getBackground(),
            (nativeView ?: jsCannotRead("getResources")).getResources(),
        )
    }

    open fun __symbol_backgroundInternalProperty_getDefault(): Drawable? =
        __symbol_backgroundInternalProperty_getDefault__own()

    private fun __symbol_backgroundInternalProperty_setNative__own(value: Any?) {
        this._redrawNativeBackground(value)
    }

    open fun __symbol_backgroundInternalProperty_setNative(value: Any?) =
        __symbol_backgroundInternalProperty_setNative__own(value)

    private fun __symbol_minWidthProperty_setNative__own(value: Any?) {
        if (
            ((this.parent is CustomLayoutView) &&
                jsTruthy(
                    jsCast(
                        (this.parent as CustomLayoutView).nativeViewProtected,
                        ViewGroup::class.java,
                    )
                ))
        ) {
            ((this.parent as CustomLayoutView)
                    ?: jsCannotRead("_setChildMinWidthNative"))
                ._setChildMinWidthNative(this, value)
        } else {
            (this._setMinWidthNative ?: jsNotAFunction("this._setMinWidthNative"))(
                value
            )
        }
    }

    open fun __symbol_minWidthProperty_setNative(value: Any?) =
        __symbol_minWidthProperty_setNative__own(value)

    private fun __symbol_minHeightProperty_setNative__own(value: Any?) {
        if (
            ((this.parent is CustomLayoutView) &&
                jsTruthy(
                    jsCast(
                        (this.parent as CustomLayoutView).nativeViewProtected,
                        ViewGroup::class.java,
                    )
                ))
        ) {
            ((this.parent as CustomLayoutView)
                    ?: jsCannotRead("_setChildMinHeightNative"))
                ._setChildMinHeightNative(this, value)
        } else {
            (this._setMinHeightNative ?: jsNotAFunction("this._setMinHeightNative"))(
                value
            )
        }
    }

    open fun __symbol_minHeightProperty_setNative(value: Any?) =
        __symbol_minHeightProperty_setNative__own(value)

    override fun _applyBackground(
        background: Any?,
        isBorderDrawable: Boolean,
        onlyColor: Boolean,
        backgroundDrawable: Drawable?,
    ) {
        val bg: Background = (background as? Background) ?: jsCast(background, Background::class.java) ?: return
        var bgDrawable = backgroundDrawable
        val nativeView: android_view_View =
            (this.nativeViewProtected as? android_view_View) ?: return
        if (onlyColor) {
            val backgroundColor: Double = (bg.color ?: jsCannotRead("android")).android
            if (isBorderDrawable) {
                val cached = this._cachedDrawable
                bgDrawable =
                    if (cached != null) AndroidHelper.getCopyOrDrawable(cached, nativeView.resources)
                    else null
                nativeView.background = bgDrawable
            }
            if (this.needsNativeDrawableFill && bgDrawable != null) {
                bgDrawable.mutate()
                AndroidHelper.setDrawableColor(backgroundColor, bgDrawable)
                bgDrawable.invalidateSelf()
            } else {
                nativeView.setBackgroundColor(backgroundColor.toLong().toInt())
            }
        } else {
            if ((bg.clearFlags.toInt() and BackgroundClearFlags.CLEAR_BACKGROUND_COLOR.toInt()) != 0) {
                if (bgDrawable != null) {
                    bgDrawable.mutate()
                    AndroidHelper.clearDrawableColor(bgDrawable)
                    bgDrawable.invalidateSelf()
                } else {
                    nativeView.setBackgroundColor(-1)
                }
            }
            if (bg.isEmpty()) {
                val defaultDrawable = this._cachedDrawable
                if (bgDrawable !== defaultDrawable) {
                    nativeView.background = defaultDrawable
                }
            } else {
                if (isBorderDrawable) {
                    Core_ui_styling_background.refreshBorderDrawable(
                        this,
                        bgDrawable as BorderDrawable?,
                    )
                } else {
                    val borderDrawable =
                        BorderDrawable(
                            org.nativescript.kit.layout.getDisplayDensity().toFloat(),
                            "${this.javaClass.simpleName}(${this._domId?.toInt() ?: 0})",
                        )
                    Core_ui_styling_background.refreshBorderDrawable(this, borderDrawable)
                    nativeView.background = borderDrawable
                }
            }
        }
    }

    open fun _drawBoxShadow(boxShadows: JSArray<Any?>?) {
        val nativeView: android_view_View? =
            jsCast(this.nativeViewProtected, android_view_View::class.java)
        val valueCount: Double = 6.0
        val nativeArray: JSArray<Double>? =
            jsUnlessNullish(
                JSArray(
                    IntArray(((boxShadows ?: jsCannotRead("length")).length * valueCount).toInt())
                        .map { it.toDouble() }
                )
            ) {
                jsArrayFrom(it) { jsConvertedNumber(it) }
            }
        var i: Double = 0.0
        val length: Double = (boxShadows ?: jsCannotRead("length")).length
        while (i < length) {
            val boxShadow: Any? = (boxShadows ?: jsCannotRead(js(i))).element(i)
            val nativeIndex: Double = i * valueCount
            (nativeArray ?: jsCannotSet(js(nativeIndex + 0.0)))[nativeIndex + 0.0] =
                jsCastCarried(jsGet(boxShadow, "color"), Color::class.java).android
            (nativeArray ?: jsCannotSet(js(nativeIndex + 1.0)))[nativeIndex + 1.0] =
                (jsConvertedNumberOrNull(jsGet(boxShadow, "spreadRadius")) ?: Double.NaN)
            (nativeArray ?: jsCannotSet(js(nativeIndex + 2.0)))[nativeIndex + 2.0] =
                (jsConvertedNumberOrNull(jsGet(boxShadow, "blurRadius")) ?: Double.NaN)
            (nativeArray ?: jsCannotSet(js(nativeIndex + 3.0)))[nativeIndex + 3.0] =
                (jsConvertedNumberOrNull(jsGet(boxShadow, "offsetX")) ?: Double.NaN)
            (nativeArray ?: jsCannotSet(js(nativeIndex + 4.0)))[nativeIndex + 4.0] =
                (jsConvertedNumberOrNull(jsGet(boxShadow, "offsetY")) ?: Double.NaN)
            (nativeArray ?: jsCannotSet(js(nativeIndex + 5.0)))[nativeIndex + 5.0] =
                (if (jsTruthy(jsConvertedBooleanOrNull(jsGet(boxShadow, "inset")))) 1.0 else 0.0)
            i += 1.0
        }
        Utils.drawBoxShadow(
            nativeView,
            nativeArray?.elements?.map { it.toLong().toInt() }?.toIntArray(),
        )
    }

    override fun _redrawNativeBackground(value: Any?) {
        if ((value is Background)) {
            this.onBackgroundOrBorderPropertyChanged()
        } else {
            val nativeView: android_view_View? =
                jsCast(this.nativeViewProtected, android_view_View::class.java)
            (nativeView ?: jsCannotRead("setBackground")).setBackground(
                jsCastCarried(value, Drawable::class.java)
            )
            if (jsTruthy(this._isPaddingRelative)) {
                (nativeView ?: jsCannotRead("setPaddingRelative")).setPaddingRelative(
                    this.effectivePaddingLeft.toLong().toInt(),
                    this.effectivePaddingTop.toLong().toInt(),
                    this.effectivePaddingRight.toLong().toInt(),
                    this.effectivePaddingBottom.toLong().toInt(),
                )
            } else {
                (nativeView ?: jsCannotRead("setPadding")).setPadding(
                    this.effectivePaddingLeft.toLong().toInt(),
                    this.effectivePaddingTop.toLong().toInt(),
                    this.effectivePaddingRight.toLong().toInt(),
                    this.effectivePaddingBottom.toLong().toInt(),
                )
            }
        }
    }

    open fun onBackgroundOrBorderPropertyChanged() {
        val nativeView: android_view_View =
            (this.nativeViewProtected as? android_view_View) ?: return
        val background: Background = this.style?.backgroundInternal ?: return
        val drawable: Drawable? = nativeView.background
        val isBorderDrawable: Boolean = drawable is BorderDrawable
        if (!this._cachedDrawableInit) {
            this._cachedDrawableInit = true
            this._cachedDrawable = drawable
        }
        if ((background.clearFlags.toInt() and BackgroundClearFlags.CLEAR_BOX_SHADOW.toInt()) != 0) {
            if (drawable != null) {
                nativeView.background = this._cachedDrawable
            }
        }
        val onlyColor: Boolean =
            !background.hasBorderWidth() &&
                !background.hasBorderRadius() &&
                !background.hasBoxShadows() &&
                !jsTruthy(background.clipPath) &&
                !jsTruthy(background.image) &&
                background.color != null
        this._applyBackground(background, isBorderDrawable, onlyColor, drawable)
        if (background.hasBoxShadows()) {
            this._drawBoxShadow(background.getBoxShadows_())
        }
        val leftPadding: Int =
            Math.ceil((this.effectiveBorderLeftWidth ?: 0.0) + this.effectivePaddingLeft).toInt()
        val topPadding: Int =
            Math.ceil((this.effectiveBorderTopWidth ?: 0.0) + this.effectivePaddingTop).toInt()
        val rightPadding: Int =
            Math.ceil((this.effectiveBorderRightWidth ?: 0.0) + this.effectivePaddingRight).toInt()
        val bottomPadding: Int =
            Math.ceil((this.effectiveBorderBottomWidth ?: 0.0) + this.effectivePaddingBottom).toInt()
        if (this._isPaddingRelative == true) {
            nativeView.setPaddingRelative(leftPadding, topPadding, rightPadding, bottomPadding)
        } else {
            nativeView.setPadding(leftPadding, topPadding, rightPadding, bottomPadding)
        }
        background.clearFlags = BackgroundClearFlags.NONE
    }

    override fun accessibilityAnnouncement(msg: String?) {
        val message: String = msg ?: this.accessibilityLabel
        this.sendAccessibilityEvent(
            jsObjectOf(
                "androidAccessibilityEvent" to AndroidAccessibilityEvent.ANNOUNCEMENT,
                "message" to message,
            )
        )
    }

    fun accessibilityScreenChanged__View() {
        this.sendAccessibilityEvent(
            jsObjectOf(
                "androidAccessibilityEvent" to AndroidAccessibilityEvent.WINDOW_STATE_CHANGED
            )
        )
    }

    override fun accessibilityScreenChanged() {
        this.sendAccessibilityEvent(
            jsObjectOf(
                "androidAccessibilityEvent" to AndroidAccessibilityEvent.WINDOW_STATE_CHANGED
            )
        )
    }

    override val jsDeclaredKeys: List<String>
        get() =
            ArrayList<String>(11).also { __k ->
                __k.addAll(super.jsDeclaredKeys)
                if ((jsMadeBits1 and (1L shl 47)) != 0L) __k.add("_dialogFragment")
                if ((jsMadeBits1 and (1L shl 49)) != 0L) __k.add("touchListenerIsSet")
                if ((jsMadeBits1 and (1L shl 50)) != 0L) __k.add("touchListener")
                if ((jsMadeBits1 and (1L shl 51)) != 0L) __k.add("layoutChangeListenerIsSet")
                if ((jsMadeBits1 and (1L shl 52)) != 0L) __k.add("layoutChangeListener")
                if ((jsMadeBits1 and (1L shl 53)) != 0L) __k.add("_rootManager")
                if ((jsMadeBits1 and (1L shl 54)) != 0L) __k.add("insetListenerIsSet")
            }

    override val jsClassName: String?
        get() = "View"

    private object JSSymbolKeys {
        val index =
            JSKeyIndex(49) {
                when (it) {
                    0 ->
                        (Core_ui_core_view_view_common.androidOverflowEdgeProperty.setNative?.key
                            ?: "undefined")
                    1 ->
                        (Core_ui_core_view_view_common.isEnabledProperty.setNative?.key
                            ?: "undefined")
                    2 ->
                        (Core_ui_core_view_view_common.originXProperty.getDefault?.key
                            ?: "undefined")
                    3 ->
                        (Core_ui_core_view_view_common.originXProperty.setNative?.key
                            ?: "undefined")
                    4 ->
                        (Core_ui_core_view_view_common.originYProperty.getDefault?.key
                            ?: "undefined")
                    5 ->
                        (Core_ui_core_view_view_common.originYProperty.setNative?.key
                            ?: "undefined")
                    6 ->
                        (Core_ui_core_view_view_common.isUserInteractionEnabledProperty.setNative
                            ?.key ?: "undefined")
                    7 ->
                        (Core_ui_core_view_base_index.hiddenProperty.getDefault?.key ?: "undefined")
                    8 -> (Core_ui_core_view_base_index.hiddenProperty.setNative?.key ?: "undefined")
                    9 ->
                        (Core_ui_styling_style_properties.visibilityProperty.getDefault?.key
                            ?: "undefined")
                    10 ->
                        (Core_ui_styling_style_properties.visibilityProperty.setNative?.key
                            ?: "undefined")
                    11 ->
                        (Core_ui_styling_style_properties.opacityProperty.getDefault?.key
                            ?: "undefined")
                    12 ->
                        (Core_ui_styling_style_properties.opacityProperty.setNative?.key
                            ?: "undefined")
                    13 ->
                        (Core_accessibility_accessibility_properties.accessibilityRoleProperty
                            .setNative
                            ?.key ?: "undefined")
                    14 ->
                        (Core_accessibility_accessibility_properties.accessibilityLiveRegionProperty
                            .setNative
                            ?.key ?: "undefined")
                    15 ->
                        (Core_accessibility_accessibility_properties.accessibilityStateProperty
                            .setNative
                            ?.key ?: "undefined")
                    16 ->
                        (Core_ui_styling_style_properties.horizontalAlignmentProperty.getDefault
                            ?.key ?: "undefined")
                    17 ->
                        (Core_ui_styling_style_properties.horizontalAlignmentProperty.setNative?.key
                            ?: "undefined")
                    18 ->
                        (Core_ui_styling_style_properties.verticalAlignmentProperty.getDefault?.key
                            ?: "undefined")
                    19 ->
                        (Core_ui_styling_style_properties.verticalAlignmentProperty.setNative?.key
                            ?: "undefined")
                    20 ->
                        (Core_ui_core_view_view_common.statusBarStyleProperty.getDefault?.key
                            ?: "undefined")
                    21 ->
                        (Core_ui_core_view_view_common.statusBarStyleProperty.setNative?.key
                            ?: "undefined")
                    22 ->
                        (Core_ui_styling_style_properties.directionProperty.setNative?.key
                            ?: "undefined")
                    23 ->
                        (Core_ui_core_view_view_common.testIDProperty.setNative?.key ?: "undefined")
                    24 ->
                        (Core_accessibility_accessibility_properties.accessibilityEnabledProperty
                            .setNative
                            ?.key ?: "undefined")
                    25 ->
                        (Core_accessibility_accessibility_properties.accessibilityIdentifierProperty
                            .setNative
                            ?.key ?: "undefined")
                    26 ->
                        (Core_accessibility_accessibility_properties.accessibilityValueProperty
                            .setNative
                            ?.key ?: "undefined")
                    27 ->
                        (Core_accessibility_accessibility_properties.accessibilityLabelProperty
                            .setNative
                            ?.key ?: "undefined")
                    28 ->
                        (Core_accessibility_accessibility_properties.accessibilityHintProperty
                            .setNative
                            ?.key ?: "undefined")
                    29 ->
                        (Core_accessibility_accessibility_properties.accessibilityHiddenProperty
                            .setNative
                            ?.key ?: "undefined")
                    30 ->
                        (Core_accessibility_accessibility_properties
                            .accessibilityMediaSessionProperty
                            .setNative
                            ?.key ?: "undefined")
                    31 ->
                        (Core_ui_styling_style_properties.androidElevationProperty.getDefault?.key
                            ?: "undefined")
                    32 ->
                        (Core_ui_styling_style_properties.androidElevationProperty.setNative?.key
                            ?: "undefined")
                    33 ->
                        (Core_ui_styling_style_properties.androidDynamicElevationOffsetProperty
                            .getDefault
                            ?.key ?: "undefined")
                    34 ->
                        (Core_ui_styling_style_properties.androidDynamicElevationOffsetProperty
                            .setNative
                            ?.key ?: "undefined")
                    35 ->
                        (Core_ui_styling_style_properties.rotateProperty.setNative?.key
                            ?: "undefined")
                    36 ->
                        (Core_ui_styling_style_properties.rotateXProperty.setNative?.key
                            ?: "undefined")
                    37 ->
                        (Core_ui_styling_style_properties.rotateYProperty.setNative?.key
                            ?: "undefined")
                    38 ->
                        (Core_ui_styling_style_properties.perspectiveProperty.setNative?.key
                            ?: "undefined")
                    39 ->
                        (Core_ui_styling_style_properties.scaleXProperty.setNative?.key
                            ?: "undefined")
                    40 ->
                        (Core_ui_styling_style_properties.scaleYProperty.setNative?.key
                            ?: "undefined")
                    41 ->
                        (Core_ui_styling_style_properties.translateXProperty.setNative?.key
                            ?: "undefined")
                    42 ->
                        (Core_ui_styling_style_properties.translateYProperty.setNative?.key
                            ?: "undefined")
                    43 ->
                        (Core_ui_styling_style_properties.zIndexProperty.getDefault?.key
                            ?: "undefined")
                    44 ->
                        (Core_ui_styling_style_properties.zIndexProperty.setNative?.key
                            ?: "undefined")
                    45 ->
                        (Core_ui_styling_style_properties.backgroundInternalProperty.getDefault?.key
                            ?: "undefined")
                    46 ->
                        (Core_ui_styling_style_properties.backgroundInternalProperty.setNative?.key
                            ?: "undefined")
                    47 ->
                        (Core_ui_styling_style_properties.minWidthProperty.setNative?.key
                            ?: "undefined")
                    48 ->
                        (Core_ui_styling_style_properties.minHeightProperty.setNative?.key
                            ?: "undefined")
                    else -> ""
                }
            }
    }

    override fun jsGet(key: String): Any? =
        when (key) {
            "_dialogFragment" ->
                if ((jsMadeBits1 and (1L shl 47)) != 0L) this._dialogFragment else null
            "touchListenerIsSet" ->
                if ((jsMadeBits1 and (1L shl 49)) != 0L) this.touchListenerIsSet else null
            "touchListener" -> if ((jsMadeBits1 and (1L shl 50)) != 0L) this.touchListener else null
            "layoutChangeListenerIsSet" ->
                if ((jsMadeBits1 and (1L shl 51)) != 0L) this.layoutChangeListenerIsSet else null
            "layoutChangeListener" ->
                if ((jsMadeBits1 and (1L shl 52)) != 0L) this.layoutChangeListener else null
            "_rootManager" -> if ((jsMadeBits1 and (1L shl 53)) != 0L) this._rootManager else null
            "insetListenerIsSet" ->
                if ((jsMadeBits1 and (1L shl 54)) != 0L) this.insetListenerIsSet else null
            "isLayoutRequired" -> this.isLayoutRequired
            "isLayoutValid" -> this.isLayoutValid
            "_hasFragments" -> this._hasFragments
            "_observe" ->
                jsFunction { __a ->
                    this._observe(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsFunction1<Any?, Unit>(__a.getOrNull(1)),
                        __a.getOrNull(2),
                    )
                    null
                }
            "addEventListener" ->
                jsFunction { __a ->
                    this.addEventListener(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsFunction1<EventData, Unit>(__a.getOrNull(1)),
                        __a.getOrNull(2),
                        jsConvertedBooleanOrNull(__a.getOrNull(3)),
                    )
                    null
                }
            "removeEventListener" ->
                jsFunction { __a ->
                    this.removeEventListener(
                        jsConvertedStringOrNull(__a.getOrNull(0)),
                        jsUnlessNullish(__a.getOrNull(1)) { jsFunction1<EventData, Unit>(it) },
                        __a.getOrNull(2),
                    )
                    null
                }
            "setInsetListener" ->
                jsFunction {
                    this.setInsetListener()
                    null
                }
            "clearInsetListener" ->
                jsFunction {
                    this.clearInsetListener()
                    null
                }
            "needsInsetListener" -> jsFunction { this.needsInsetListener() }
            "_getChildFragmentManager" -> jsFunction { this._getChildFragmentManager() }
            "_getRootFragmentManager" -> jsFunction { this._getRootFragmentManager() }
            "onLoaded" ->
                jsFunction {
                    this.onLoaded()
                    null
                }
            "onUnloaded" ->
                jsFunction {
                    this.onUnloaded()
                    null
                }
            "onBackPressed" -> jsFunction { this.onBackPressed() }
            "handleGestureTouch" ->
                jsFunction { __a ->
                    this.handleGestureTouch(
                        jsCast(__a.getOrNull(0), MotionEvent::class.java),
                        jsCast(__a.getOrNull(1), View::class.java),
                    )
                }
            "hasGestureObservers" -> jsFunction { this.hasGestureObservers() }
            "initNativeView" ->
                jsFunction {
                    this.initNativeView()
                    null
                }
            "needsOnLayoutChangeListener" -> jsFunction { this.needsOnLayoutChangeListener() }
            "disposeNativeView" ->
                jsFunction {
                    this.disposeNativeView()
                    null
                }
            "setOnTouchListener" ->
                jsFunction {
                    this.setOnTouchListener()
                    null
                }
            "setOnLayoutChangeListener" ->
                jsFunction {
                    this.setOnLayoutChangeListener()
                    null
                }
            "layoutNativeView" ->
                jsFunction { __a ->
                    this.layoutNativeView(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                        jsConvertedNumberOrZero(__a.getOrNull(2)),
                        jsConvertedNumberOrZero(__a.getOrNull(3)),
                    )
                    null
                }
            "requestLayout" ->
                jsFunction {
                    this.requestLayout()
                    null
                }
            "measure" ->
                jsFunction { __a ->
                    this.measure(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "layout" ->
                jsFunction { __a ->
                    this.layout(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                        jsConvertedNumberOrZero(__a.getOrNull(2)),
                        jsConvertedNumberOrZero(__a.getOrNull(3)),
                    )
                    null
                }
            "onMeasure" ->
                jsFunction { __a ->
                    this.onMeasure(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                    )
                    null
                }
            "onLayout" ->
                jsFunction { __a ->
                    this.onLayout(
                        jsConvertedNumberOrZero(__a.getOrNull(0)),
                        jsConvertedNumberOrZero(__a.getOrNull(1)),
                        jsConvertedNumberOrZero(__a.getOrNull(2)),
                        jsConvertedNumberOrZero(__a.getOrNull(3)),
                    )
                    null
                }
            "_getCurrentLayoutBounds" -> jsFunction { this._getCurrentLayoutBounds() }
            "getMeasuredWidth" -> jsFunction { this.getMeasuredWidth() }
            "getMeasuredHeight" -> jsFunction { this.getMeasuredHeight() }
            "focus" -> jsFunction { this.focus() }
            "getLocationInWindow" -> jsFunction { this.getLocationInWindow() }
            "getLocationOnScreen" -> jsFunction { this.getLocationOnScreen() }
            "getLocationRelativeTo" ->
                jsFunction { __a ->
                    this.getLocationRelativeTo(jsCast(__a.getOrNull(0), ViewCommon::class.java))
                }
            "_showNativeModalView" ->
                jsFunction { __a ->
                    this._showNativeModalView(
                        jsCast(__a.getOrNull(0), ViewCommon::class.java),
                        __a.getOrNull(1),
                    )
                    null
                }
            "getClosestWindow" -> jsFunction { this.getClosestWindow() }
            "getDefaultElevation" -> jsFunction { this.getDefaultElevation() }
            "getDefaultDynamicElevationOffset" ->
                jsFunction { this.getDefaultDynamicElevationOffset() }
            "refreshStateListAnimator" ->
                jsFunction {
                    this.refreshStateListAnimator()
                    null
                }
            "_drawBoxShadow" ->
                jsFunction { __a ->
                    this._drawBoxShadow(
                        (if (jsIsNullish(__a.getOrNull(0))) null
                        else jsArrayFrom(__a.getOrNull(0)) { it })
                    )
                    null
                }
            "_redrawNativeBackground" ->
                jsFunction { __a ->
                    this._redrawNativeBackground(__a.getOrNull(0))
                    null
                }
            "onBackgroundOrBorderPropertyChanged" ->
                jsFunction {
                    this.onBackgroundOrBorderPropertyChanged()
                    null
                }
            "accessibilityAnnouncement" ->
                jsFunction { __a ->
                    this.accessibilityAnnouncement(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "accessibilityScreenChanged" ->
                jsFunction {
                    this.accessibilityScreenChanged()
                    null
                }
            "_getFragmentManager" -> jsFunction { this._getFragmentManager() }
            "_setDefaultPaddings" ->
                jsFunction { __a ->
                    this._setDefaultPaddings(__a.getOrNull(0))
                    null
                }
            "_hideNativeModalView" ->
                jsFunction { __a ->
                    this._hideNativeModalView(
                        jsCast(__a.getOrNull(0), ViewCommon::class.java),
                        jsFunction0<Unit>(__a.getOrNull(1)),
                    )
                    null
                }
            "updateStatusBarStyle" ->
                jsFunction { __a ->
                    this.updateStatusBarStyle(jsConvertedStringOrNull(__a.getOrNull(0)))
                    null
                }
            "setAccessibilityIdentifier" ->
                jsFunction { __a ->
                    this.setAccessibilityIdentifier_(
                        __a.getOrNull(0),
                        jsConvertedStringOrNull(__a.getOrNull(1)),
                    )
                    null
                }
            "_applyBackground" ->
                jsFunction { __a ->
                    this._applyBackground(
                        __a.getOrNull(0),
                        jsConvertedBooleanOrFalse(__a.getOrNull(1)),
                        jsConvertedBooleanOrFalse(__a.getOrNull(2)),
                        jsCast(__a.getOrNull(3), Drawable::class.java),
                    )
                    null
                }
            else ->
                if (!jsIsSymbolKey(key) && key != "undefined") super.jsGet(key)
                else
                    when (JSSymbolKeys.index.of(key)) {
                        0 ->
                            jsFunction { __a ->
                                this.__symbol_androidOverflowEdgeProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        1 ->
                            jsFunction { __a ->
                                this.__symbol_isEnabledProperty_setNative__own(
                                    jsConvertedBooleanOrFalse(__a.getOrNull(0))
                                )
                                null
                            }
                        2 -> jsFunction { this.__symbol_originXProperty_getDefault__own() }
                        3 ->
                            jsFunction { __a ->
                                this.__symbol_originXProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        4 -> jsFunction { this.__symbol_originYProperty_getDefault__own() }
                        5 ->
                            jsFunction { __a ->
                                this.__symbol_originYProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        6 ->
                            jsFunction { __a ->
                                this.__symbol_isUserInteractionEnabledProperty_setNative__own(
                                    jsConvertedBooleanOrFalse(__a.getOrNull(0))
                                )
                                null
                            }
                        7 -> jsFunction { this.__symbol_hiddenProperty_getDefault__own() }
                        8 ->
                            jsFunction { __a ->
                                this.__symbol_hiddenProperty_setNative__own(
                                    jsConvertedBooleanOrFalse(__a.getOrNull(0))
                                )
                                null
                            }
                        9 -> jsFunction { this.__symbol_visibilityProperty_getDefault__own() }
                        10 ->
                            jsFunction { __a ->
                                this.__symbol_visibilityProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        11 -> jsFunction { this.__symbol_opacityProperty_getDefault__own() }
                        12 ->
                            jsFunction { __a ->
                                this.__symbol_opacityProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        13 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityRoleProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        14 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityLiveRegionProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        15 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityStateProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        16 ->
                            jsFunction {
                                this.__symbol_horizontalAlignmentProperty_getDefault__own()
                            }
                        17 ->
                            jsFunction { __a ->
                                this.__symbol_horizontalAlignmentProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        18 ->
                            jsFunction { this.__symbol_verticalAlignmentProperty_getDefault__own() }
                        19 ->
                            jsFunction { __a ->
                                this.__symbol_verticalAlignmentProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        20 -> jsFunction { this.__symbol_statusBarStyleProperty_getDefault__own() }
                        21 ->
                            jsFunction { __a ->
                                this.__symbol_statusBarStyleProperty_setNative__own(
                                    __a.getOrNull(0)
                                )
                                null
                            }
                        22 ->
                            jsFunction { __a ->
                                this.__symbol_directionProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        23 ->
                            jsFunction { __a ->
                                this.__symbol_testIDProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        24 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityEnabledProperty_setNative__own(
                                    jsConvertedBooleanOrFalse(__a.getOrNull(0))
                                )
                                null
                            }
                        25 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityIdentifierProperty_setNative__own(
                                    jsConvertedStringOrNull(__a.getOrNull(0))
                                )
                                null
                            }
                        26 ->
                            jsFunction {
                                this.__symbol_accessibilityValueProperty_setNative__own(null)
                                null
                            }
                        27 ->
                            jsFunction {
                                this.__symbol_accessibilityLabelProperty_setNative__own(null)
                                null
                            }
                        28 ->
                            jsFunction {
                                this.__symbol_accessibilityHintProperty_setNative__own(null)
                                null
                            }
                        29 ->
                            jsFunction { __a ->
                                this.__symbol_accessibilityHiddenProperty_setNative__own(
                                    jsConvertedBooleanOrFalse(__a.getOrNull(0))
                                )
                                null
                            }
                        30 ->
                            jsFunction {
                                this.__symbol_accessibilityMediaSessionProperty_setNative__own(null)
                                null
                            }
                        31 ->
                            jsFunction { this.__symbol_androidElevationProperty_getDefault__own() }
                        32 ->
                            jsFunction {
                                this.__symbol_androidElevationProperty_setNative__own(0.0)
                                null
                            }
                        33 ->
                            jsFunction {
                                this
                                    .__symbol_androidDynamicElevationOffsetProperty_getDefault__own()
                            }
                        34 ->
                            jsFunction {
                                this.__symbol_androidDynamicElevationOffsetProperty_setNative__own(
                                    0.0
                                )
                                null
                            }
                        35 ->
                            jsFunction { __a ->
                                this.__symbol_rotateProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        36 ->
                            jsFunction { __a ->
                                this.__symbol_rotateXProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        37 ->
                            jsFunction { __a ->
                                this.__symbol_rotateYProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        38 ->
                            jsFunction { __a ->
                                this.__symbol_perspectiveProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        39 ->
                            jsFunction { __a ->
                                this.__symbol_scaleXProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        40 ->
                            jsFunction { __a ->
                                this.__symbol_scaleYProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        41 ->
                            jsFunction { __a ->
                                this.__symbol_translateXProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        42 ->
                            jsFunction { __a ->
                                this.__symbol_translateYProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        43 -> jsFunction { this.__symbol_zIndexProperty_getDefault__own() }
                        44 ->
                            jsFunction { __a ->
                                this.__symbol_zIndexProperty_setNative__own(
                                    jsConvertedNumberOrZero(__a.getOrNull(0))
                                )
                                null
                            }
                        45 ->
                            jsFunction {
                                this.__symbol_backgroundInternalProperty_getDefault__own()
                            }
                        46 ->
                            jsFunction { __a ->
                                this.__symbol_backgroundInternalProperty_setNative__own(
                                    __a.getOrNull(0)
                                )
                                null
                            }
                        47 ->
                            jsFunction { __a ->
                                this.__symbol_minWidthProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        48 ->
                            jsFunction { __a ->
                                this.__symbol_minHeightProperty_setNative__own(__a.getOrNull(0))
                                null
                            }
                        else -> super.jsGet(key)
                    }
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            "_dialogFragment" ->
                this._dialogFragment =
                    jsCast(value, androidx_fragment_app_DialogFragment::class.java)
            "touchListenerIsSet" ->
                this.touchListenerIsSet = jsConvertedBooleanOrNull(value, "touchListenerIsSet")
            "touchListener" ->
                this.touchListener = jsCast(value, android_view_View.OnTouchListener::class.java)
            "layoutChangeListenerIsSet" ->
                this.layoutChangeListenerIsSet =
                    jsConvertedBooleanOrNull(value, "layoutChangeListenerIsSet")
            "layoutChangeListener" ->
                this.layoutChangeListener =
                    jsCast(value, android_view_View.OnLayoutChangeListener::class.java)
            "_rootManager" -> this._rootManager = jsCast(value, FragmentManager::class.java)
            "insetListenerIsSet" ->
                this.insetListenerIsSet = jsConvertedBooleanOrNull(value, "insetListenerIsSet")
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasDeclaredSymbol(key: String): Boolean =
        JSSymbolKeys.index.of(key) >= 0 || super<ViewCommon>.jsHasDeclaredSymbol(key)

    override fun jsInvokeSymbol0(key: String, notFound: Any?): Any? =
        when (JSSymbolKeys.index.of(key)) {
            2 -> this.__symbol_originXProperty_getDefault__own()
            4 -> this.__symbol_originYProperty_getDefault__own()
            7 -> this.__symbol_hiddenProperty_getDefault__own()
            9 -> this.__symbol_visibilityProperty_getDefault__own()
            11 -> this.__symbol_opacityProperty_getDefault__own()
            16 -> this.__symbol_horizontalAlignmentProperty_getDefault__own()
            18 -> this.__symbol_verticalAlignmentProperty_getDefault__own()
            20 -> this.__symbol_statusBarStyleProperty_getDefault__own()
            31 -> this.__symbol_androidElevationProperty_getDefault__own()
            33 -> this.__symbol_androidDynamicElevationOffsetProperty_getDefault__own()
            43 -> this.__symbol_zIndexProperty_getDefault__own()
            45 -> this.__symbol_backgroundInternalProperty_getDefault__own()
            else -> notFound
        }

    override fun jsInvokeSymbol1(key: String, value: Any?): Boolean =
        when (JSSymbolKeys.index.of(key)) {
            0 -> { this.__symbol_androidOverflowEdgeProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            1 -> { this.__symbol_isEnabledProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            3 -> { this.__symbol_originXProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            5 -> { this.__symbol_originYProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            6 -> { this.__symbol_isUserInteractionEnabledProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            8 -> { this.__symbol_hiddenProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            10 -> { this.__symbol_visibilityProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            12 -> { this.__symbol_opacityProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            13 -> { this.__symbol_accessibilityRoleProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            14 -> { this.__symbol_accessibilityLiveRegionProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            15 -> { this.__symbol_accessibilityStateProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            17 -> { this.__symbol_horizontalAlignmentProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            19 -> { this.__symbol_verticalAlignmentProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            21 -> { this.__symbol_statusBarStyleProperty_setNative__own(value); true }
            22 -> { this.__symbol_directionProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            23 -> { this.__symbol_testIDProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            24 -> { this.__symbol_accessibilityEnabledProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            25 -> { this.__symbol_accessibilityIdentifierProperty_setNative__own(jsConvertedStringOrNull(value)); true }
            26 -> { this.__symbol_accessibilityValueProperty_setNative__own(null); true }
            27 -> { this.__symbol_accessibilityLabelProperty_setNative__own(null); true }
            28 -> { this.__symbol_accessibilityHintProperty_setNative__own(null); true }
            29 -> { this.__symbol_accessibilityHiddenProperty_setNative__own(jsConvertedBooleanOrFalse(value)); true }
            30 -> { this.__symbol_accessibilityMediaSessionProperty_setNative__own(null); true }
            32 -> { this.__symbol_androidElevationProperty_setNative__own(0.0); true }
            34 -> { this.__symbol_androidDynamicElevationOffsetProperty_setNative__own(0.0); true }
            35 -> { this.__symbol_rotateProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            36 -> { this.__symbol_rotateXProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            37 -> { this.__symbol_rotateYProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            38 -> { this.__symbol_perspectiveProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            39 -> { this.__symbol_scaleXProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            40 -> { this.__symbol_scaleYProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            41 -> { this.__symbol_translateXProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            42 -> { this.__symbol_translateYProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            44 -> { this.__symbol_zIndexProperty_setNative__own(jsConvertedNumberOrZero(value)); true }
            46 -> { this.__symbol_backgroundInternalProperty_setNative__own(value); true }
            47 -> { this.__symbol_minWidthProperty_setNative__own(value); true }
            48 -> { this.__symbol_minHeightProperty_setNative__own(value); true }
            else -> false
        }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "isLayoutRequired",
            "isLayoutValid",
            "_hasFragments",
            "_observe",
            "addEventListener",
            "removeEventListener",
            "setInsetListener",
            "clearInsetListener",
            "needsInsetListener",
            "_getChildFragmentManager",
            "_getRootFragmentManager",
            "onLoaded",
            "onUnloaded",
            "onBackPressed",
            "handleGestureTouch",
            "hasGestureObservers",
            "initNativeView",
            "needsOnLayoutChangeListener",
            "disposeNativeView",
            "setOnTouchListener",
            "setOnLayoutChangeListener",
            "layoutNativeView",
            "requestLayout",
            "measure",
            "layout",
            "onMeasure",
            "onLayout",
            "_getCurrentLayoutBounds",
            "getMeasuredWidth",
            "getMeasuredHeight",
            "focus",
            "getLocationInWindow",
            "getLocationOnScreen",
            "getLocationRelativeTo",
            "_showNativeModalView",
            "getClosestWindow",
            "getDefaultElevation",
            "getDefaultDynamicElevationOffset",
            "refreshStateListAnimator",
            "_drawBoxShadow",
            "_redrawNativeBackground",
            "onBackgroundOrBorderPropertyChanged",
            "accessibilityAnnouncement",
            "accessibilityScreenChanged",
            "_getFragmentManager",
            "_setDefaultPaddings",
            "_hideNativeModalView",
            "updateStatusBarStyle",
            "setAccessibilityIdentifier",
            "_applyBackground" -> true
            else -> super<ViewCommon>.jsHasMember(key)
        }

    companion object {
        var androidBackPressedEvent: String = Core_ui_core_view_index.androidBackPressedEvent

        fun resolveSizeAndState(
            size: Double,
            specSize: Double,
            specMode: Double,
            childMeasuredState: Double,
        ): Double {
            var result: Double = size
            when (specMode) {
                org.nativescript.kit.layout.UNSPECIFIED -> {
                    result = size
                }
                org.nativescript.kit.layout.AT_MOST -> {
                    if (specSize < size) {
                        result =
                            jsBitOr(specSize, org.nativescript.kit.layout.MEASURED_STATE_TOO_SMALL)
                    }
                }
                org.nativescript.kit.layout.EXACTLY -> {
                    result = specSize
                }
            }
            return jsBitOr(
                result,
                (jsBitAnd(childMeasuredState, org.nativescript.kit.layout.MEASURED_STATE_MASK)),
            )
        }
    }
}

@UiThread
open class ContainerView : View {
    constructor() : super() {
        this.androidOverflowEdge = "ignore"
    }

    override val jsClassName: String?
        get() = "ContainerView"

    override fun jsGet(key: String): Any? =
        when (key) {
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }
}

@UiThread
open class CustomLayoutView : ContainerView {
    constructor() : super()

    fun createNativeView__CustomLayoutView(): ContentLayout? {
        return ContentLayout((this._context as Context?))
    }

    override fun createNativeView(): Any? {
        return ContentLayout((this._context as Context?))
    }

    fun _addViewToNativeVisualTree__CustomLayoutView(
        child: Any?,
        atIndex: Double? = null,
    ): Boolean {
        val atIndex: Double = atIndex.let {
            if (it == null || it.isNaN()) 9007199254740991.0 else it
        }
        super._addViewToNativeVisualTree(
            jsCastCarried(child, ViewCommon::class.java),
            null,
        )
        if (
            (jsTruthy(jsCast(this.nativeViewProtected, ViewGroup::class.java)) &&
                jsTruthy(jsCastCarried(child, ViewCommon::class.java).nativeViewProtected))
        ) {
            if (org.nativescript.kit.Trace.isEnabled()) {
                org.nativescript.kit.Trace.write(
                    "${jsToStringThrowing(this)}.nativeView.addView(${jsToStringThrowing(jsCastCarried(child, ViewCommon::class.java))}.nativeView, ${js((atIndex ?: Double.NaN))})",
                    org.nativescript.kit.Trace.categories.VisualTreeEvents,
                )
            }
            AndroidHelper.insertNativeSubview(
                jsCast(this.nativeViewProtected, ViewGroup::class.java),
                jsCast(
                    jsCastCarried(child, ViewCommon::class.java).nativeViewProtected,
                    android_view_View::class.java,
                ),
                atIndex,
            )
            if ((child is View)) {
                this._updateNativeLayoutParams(jsCastCarried(child, View::class.java))
            }
            return true
        }
        return false
    }

    override fun _addViewToNativeVisualTree(view: ViewBase?, atIndex: Double?): Boolean {
        val child: Any? = view
        return (fun(): Boolean {
            val atIndex: Double = atIndex.let {
                if (it == null || it.isNaN()) 9007199254740991.0 else it
            }
            super._addViewToNativeVisualTree(
                jsCastCarried(child, ViewCommon::class.java),
                null,
            )
            if (
                (jsTruthy(jsCast(this.nativeViewProtected, ViewGroup::class.java)) &&
                    jsTruthy(jsCastCarried(child, ViewCommon::class.java).nativeViewProtected))
            ) {
                if (org.nativescript.kit.Trace.isEnabled()) {
                    org.nativescript.kit.Trace.write(
                        "${jsToStringThrowing(this)}.nativeView.addView(${jsToStringThrowing(jsCastCarried(child, ViewCommon::class.java))}.nativeView, ${js((atIndex ?: Double.NaN))})",
                        org.nativescript.kit.Trace.categories.VisualTreeEvents,
                    )
                }
                AndroidHelper.insertNativeSubview(
                    jsCast(this.nativeViewProtected, ViewGroup::class.java),
                    jsCast(
                        jsCastCarried(child, ViewCommon::class.java).nativeViewProtected,
                        android_view_View::class.java,
                    ),
                    atIndex,
                )
                if ((child is View)) {
                    this._updateNativeLayoutParams(
                        jsCastCarried(child, View::class.java)
                    )
                }
                return true
            }
            return false
        })()
    }

    fun _updateNativeLayoutParams__CustomLayoutView(child: View?) {}

    open fun _updateNativeLayoutParams(child: View?) {}

    fun _setChildMinWidthNative__CustomLayoutView(child: View?, value: Any?) {
        ((child ?: jsCannotRead("_setMinWidthNative"))._setMinWidthNative
            ?: jsNotAFunction("child._setMinWidthNative"))(value)
    }

    open fun _setChildMinWidthNative(child: View?, value: Any?) {
        ((child ?: jsCannotRead("_setMinWidthNative"))._setMinWidthNative
            ?: jsNotAFunction("child._setMinWidthNative"))(value)
    }

    fun _setChildMinHeightNative__CustomLayoutView(child: View?, value: Any?) {
        ((child ?: jsCannotRead("_setMinHeightNative"))._setMinHeightNative
            ?: jsNotAFunction("child._setMinHeightNative"))(value)
    }

    open fun _setChildMinHeightNative(child: View?, value: Any?) {
        ((child ?: jsCannotRead("_setMinHeightNative"))._setMinHeightNative
            ?: jsNotAFunction("child._setMinHeightNative"))(value)
    }

    fun _removeViewFromNativeVisualTree__CustomLayoutView(child: ViewBase?) {
        super._removeViewFromNativeVisualTree((child as ViewBase?))
        val nativeView: ViewGroup? =
            jsCast(this.nativeViewProtected, ViewGroup::class.java)
        val childView: Any? =
            ((child as ViewBase?) ?: jsCannotRead("nativeViewProtected")).nativeViewProtected
        if ((jsTruthy(nativeView) && jsTruthy(childView))) {
            (nativeView ?: jsCannotRead("removeView")).removeView(
                (childView as android_view_View?)
            )
            if (org.nativescript.kit.Trace.isEnabled()) {
                org.nativescript.kit.Trace.write(
                    "${jsToString(nativeView)}.removeView(${jsToStringThrowing(childView)})",
                    org.nativescript.kit.Trace.categories.VisualTreeEvents,
                )
                org.nativescript.kit.Trace.notifyEvent(
                    (child as ViewBase?),
                    "childInLayoutRemovedFromNativeVisualTree",
                )
            }
        }
    }

    override fun _removeViewFromNativeVisualTree(view: ViewBase?) {
        val child = view
        super._removeViewFromNativeVisualTree((child as ViewBase?))
        val nativeView: ViewGroup? =
            jsCast(this.nativeViewProtected, ViewGroup::class.java)
        val childView: Any? =
            ((child as ViewBase?) ?: jsCannotRead("nativeViewProtected")).nativeViewProtected
        if ((jsTruthy(nativeView) && jsTruthy(childView))) {
            (nativeView ?: jsCannotRead("removeView")).removeView(
                (childView as android_view_View?)
            )
            if (org.nativescript.kit.Trace.isEnabled()) {
                org.nativescript.kit.Trace.write(
                    "${jsToString(nativeView)}.removeView(${jsToStringThrowing(childView)})",
                    org.nativescript.kit.Trace.categories.VisualTreeEvents,
                )
                org.nativescript.kit.Trace.notifyEvent(
                    (child as ViewBase?),
                    "childInLayoutRemovedFromNativeVisualTree",
                )
            }
        }
    }

    override val jsClassName: String?
        get() = "CustomLayoutView"

    override fun jsGet(key: String): Any? =
        when (key) {
            "_updateNativeLayoutParams" ->
                jsFunction { __a ->
                    this._updateNativeLayoutParams(jsCast(__a.getOrNull(0), View::class.java))
                    null
                }
            "_setChildMinWidthNative" ->
                jsFunction { __a ->
                    this._setChildMinWidthNative(
                        jsCast(__a.getOrNull(0), View::class.java),
                        __a.getOrNull(1),
                    )
                    null
                }
            "_setChildMinHeightNative" ->
                jsFunction { __a ->
                    this._setChildMinHeightNative(
                        jsCast(__a.getOrNull(0), View::class.java),
                        __a.getOrNull(1),
                    )
                    null
                }
            "_removeViewFromNativeVisualTree" ->
                jsFunction { __a ->
                    this._removeViewFromNativeVisualTree(
                        jsCast(__a.getOrNull(0), ViewBase::class.java)
                    )
                    null
                }
            "createNativeView" -> jsFunction { this.createNativeView() }
            "_addViewToNativeVisualTree" ->
                jsFunction { __a ->
                    this._addViewToNativeVisualTree(
                        jsCast(__a.getOrNull(0), ViewBase::class.java),
                        jsConvertedNumberOrNull(__a.getOrNull(1)),
                    )
                }
            else -> super.jsGet(key)
        }

    override fun jsSet(key: String, value: Any?) {
        when (key) {
            else -> super.jsSet(key, value)
        }
    }

    override fun jsHasMember(key: String): Boolean =
        when (key) {
            "_updateNativeLayoutParams",
            "_setChildMinWidthNative",
            "_setChildMinHeightNative",
            "_removeViewFromNativeVisualTree",
            "createNativeView",
            "_addViewToNativeVisualTree" -> true
            else -> super<ContainerView>.jsHasMember(key)
        }
}

@UiThread
object Core_ui_core_view_index {
    @JvmField val DOMID: String = "_domId"
    @JvmField val androidBackPressedEvent: String = "androidBackPressed"
    @JvmField val shortAnimTime: Double = 17694720.0
    @JvmField val statePressed: Double = 16842919.0
    @JvmField val stateEnabled: Double = 16842910.0
    @JvmField val styleAnimationDialog: Double = 16973826.0
    @JvmField val VERTICAL_GRAVITY_MASK: Double = 112.0
    @JvmField val HORIZONTAL_GRAVITY_MASK: Double = 7.0
    @JvmField val GRAVITY_LEFT: Double = 3.0
    @JvmField val GRAVITY_RIGHT: Double = 5.0
    @JvmField val GRAVITY_TOP: Double = 48.0
    @JvmField val GRAVITY_BOTTOM: Double = 80.0
    @JvmField val GRAVITY_CENTER_HORIZONTAL: Double = 1.0
    @JvmField val GRAVITY_FILL_HORIZONTAL: Double = 7.0
    @JvmField val GRAVITY_CENTER_VERTICAL: Double = 16.0
    @JvmField val GRAVITY_FILL_VERTICAL: Double = 112.0
    @JvmField val SYSTEM_UI_FLAG_LIGHT_STATUS_BAR: Double = 8192.0
    @JvmField val STATUS_BAR_LIGHT_BCKG: Double = -657931.0
    @JvmField val STATUS_BAR_DARK_BCKG: Double = 1711276032.0
    @JvmField val modalMap: JSMap<Double, Any?> = JSMap<Double, Any?>()
    @JvmField var TouchListener: Any? = null
    @JvmField var DialogFragment: Any? = null

    fun initializeTouchListener() {
        if (jsTruthy(Core_ui_core_view_index.TouchListener)) {
            return
        }
        Core_ui_core_view_index.TouchListener = TouchListenerImpl::class.java
    }

    fun initializeDialogFragment() {
        if (jsTruthy(Core_ui_core_view_index.DialogFragment)) {
            return
        }
        Core_ui_core_view_index.DialogFragment = DialogFragmentImpl::class.java
    }

    fun saveModal(options: Any?) {
        Core_ui_core_view_index.modalMap.set(
            ((jsCastCarried(jsGet(options, "owner"), View::class.java)._domId ?: Double.NaN)
                ?: Double.NaN),
            options,
        )
    }

    fun removeModal(domId: Double) {
        Core_ui_core_view_index.modalMap.delete(domId)
    }

    fun getModalOptions(domId: Double): Any? {
        return Core_ui_core_view_index.modalMap.get(domId)
    }

    @JvmField val INSET_LEFT: Double = 0.0
    @JvmField val INSET_TOP: Double = 4.0
    @JvmField val INSET_RIGHT: Double = 8.0
    @JvmField val INSET_BOTTOM: Double = 12.0
    @JvmField val INSET_BOTTOM_IME: Double = 32.0
    @JvmField val INSET_LEFT_CONSUMED: Double = 16.0
    @JvmField val INSET_TOP_CONSUMED: Double = 20.0
    @JvmField val INSET_RIGHT_CONSUMED: Double = 24.0
    @JvmField val INSET_BOTTOM_CONSUMED: Double = 28.0
    @JvmField val INSET_BOTTOM_IME_CONSUMED: Double = 36.0
    @JvmField val INSET_CUTOUT_LEFT: Double = 40.0
    @JvmField val INSET_CUTOUT_TOP: Double = 44.0
    @JvmField val INSET_CUTOUT_RIGHT: Double = 48.0
    @JvmField val INSET_CUTOUT_BOTTOM: Double = 52.0
    @JvmField val INSET_CUTOUT_LEFT_CONSUMED: Double = 56.0
    @JvmField val INSET_CUTOUT_TOP_CONSUMED: Double = 60.0
    @JvmField val INSET_CUTOUT_RIGHT_CONSUMED: Double = 64.0
    @JvmField val INSET_CUTOUT_BOTTOM_CONSUMED: Double = 68.0
    @JvmField
    val percentNotSupported: (android_view_View, Double) -> Nothing =
        fun(view: android_view_View?, value: Double): Nothing {
            throw JSException(JSError("PercentLength is not supported."))
        }

    fun createNativePercentLengthProperty(options: Any?) {
        var options: Any? = options
        val __d_1: Any? = options
        val getter: Any? = jsGet(__d_1, "getter")
        val setter: Any? = jsGet(__d_1, "setter")
        val auto: Double = jsConvertedNumber((jsGet(__d_1, "auto") ?: 0.0))
        var setPixels: Any? = null
        var getPixels: Any? = null
        var setPercent: Any? = null
        if (jsTruthy(getter)) {
            jsSet(
                JSPrototypes.of(View::class.java),
                jsPropertyKey(getter),
                JSMethod.nullary { __self ->
                    val __this: View? = (__self as? View)
                    (fun(): Any? {
                        if (jsTruthy(options)) {
                            setPixels = jsGet(options, "setPixels")
                            getPixels = jsGet(options, "getPixels")
                            setPercent = kotlin.run {
                                val __v_1: Any? = jsGet(options, "setPercent")
                                if (jsTruthy(__v_1)) __v_1
                                else Core_ui_core_view_index.percentNotSupported
                            }
                            options = jsNull
                        }
                        val value: Any? =
                            jsCall(getPixels, jsGet(__this, "nativeViewProtected"))
                        if (jsLooseEquals(value, auto)) {
                            return "auto"
                        } else {
                            return jsObjectOf("value" to value, "unit" to "px")
                        }
                    })()
                },
            )
        }
        if (jsTruthy(setter)) {
            jsSet(
                JSPrototypes.of(View::class.java),
                jsPropertyKey(setter),
                JSMethod.unary { __self, __a0 ->
                    val __this: View? = (__self as? View)
                    val length: Any? = __a0
                    (fun() {
                        if (jsTruthy(options)) {
                            setPixels = jsGet(options, "setPixels")
                            getPixels = jsGet(options, "getPixels")
                            setPercent = kotlin.run {
                                val __v_2: Any? = jsGet(options, "setPercent")
                                if (jsTruthy(__v_2)) __v_2
                                else Core_ui_core_view_index.percentNotSupported
                            }
                            options = jsNull
                        }
                        if (
                            jsLooseEquals(length, "auto") ||
                                jsIsNullish(length) ||
                                Core_ui_core_properties_property_shared.isCssWideKeyword(length)
                        ) {
                            jsCall(
                                setPixels,
                                jsGet(__this, "nativeViewProtected"),
                                auto,
                            )
                        } else if (jsTypeof(length) == "number") {
                            jsCall(
                                setPixels,
                                jsGet(__this, "nativeViewProtected"),
                                org.nativescript.kit.layout.round(
                                    org.nativescript.kit.layout.toDevicePixels(
                                        jsConvertedNumber(length)
                                    )
                                ),
                            )
                        } else if (
                            jsConvertedStringOrNull(jsGet((length), "unit")) == "dip"
                        ) {
                            jsCall(
                                setPixels,
                                jsGet(__this, "nativeViewProtected"),
                                org.nativescript.kit.layout.round(
                                    org.nativescript.kit.layout.toDevicePixels(
                                        (jsConvertedNumberOrNull(jsGet((length), "value"))
                                            ?: Double.NaN)
                                    )
                                ),
                            )
                        } else if (
                            jsConvertedStringOrNull(jsGet((length), "unit")) == "px"
                        ) {
                            jsCall(
                                setPixels,
                                jsGet(__this, "nativeViewProtected"),
                                org.nativescript.kit.layout.round(
                                    (jsConvertedNumberOrNull(jsGet((length), "value"))
                                        ?: Double.NaN)
                                ),
                            )
                        } else if (
                            jsConvertedStringOrNull(jsGet((length), "unit")) == "%"
                        ) {
                            jsCall(
                                setPercent,
                                jsGet(__this, "nativeViewProtected"),
                                jsGet((length), "value"),
                            )
                        } else {
                            throw JSException(
                                JSError("Unsupported PercentLength ${jsToStringThrowing(length)}")
                            )
                        }
                    })()
                },
            )
        }
    }

    fun __init() {
        try {
            if (Core_utils_constants.SDK_VERSION >= 33.0) {
            }
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_1 = JSObject()
                    __o_1["setter"] = Core_ui_styling_style_properties.marginTopProperty.setNative
                    __o_1.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginTop(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_1.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginTopPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_1
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_2 = JSObject()
                    __o_2["setter"] = Core_ui_styling_style_properties.marginRightProperty.setNative
                    __o_2.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginRight(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_2.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginRightPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_2
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_3 = JSObject()
                    __o_3["setter"] =
                        Core_ui_styling_style_properties.marginBottomProperty.setNative
                    __o_3.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginBottom(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_3.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginBottomPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_3
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_4 = JSObject()
                    __o_4["setter"] = Core_ui_styling_style_properties.marginLeftProperty.setNative
                    __o_4.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginLeft(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_4.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMarginLeftPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_4
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_5 = JSObject()
                    __o_5["setter"] = Core_ui_styling_style_properties.widthProperty.setNative
                    __o_5["auto"] = -1.0
                    __o_5.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setWidth(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_5.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setWidthPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_5
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_6 = JSObject()
                    __o_6["setter"] = Core_ui_styling_style_properties.heightProperty.setNative
                    __o_6["auto"] = -1.0
                    __o_6.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setHeight(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_6.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setHeightPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_6
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_7 = JSObject()
                    __o_7["setter"] = "_setMinWidthNative"
                    __o_7.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMinWidth(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_7
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_8 = JSObject()
                    __o_8["setter"] = "_setMinHeightNative"
                    __o_8.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMinHeight(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_8
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_9 = JSObject()
                    __o_9["setter"] = Core_ui_styling_style_properties.maxWidthProperty.setNative
                    __o_9["auto"] = -1.0
                    __o_9.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMaxWidth(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_9.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMaxWidthPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_9
                }
            )
            Core_ui_core_view_index.createNativePercentLengthProperty(
                kotlin.run {
                    val __o_10 = JSObject()
                    __o_10["setter"] = Core_ui_styling_style_properties.maxHeightProperty.setNative
                    __o_10["auto"] = -1.0
                    __o_10.defineProperty(
                        "setPixels",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMaxHeight(
                                            __a0,
                                            __a1.toLong().toInt(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_10.defineProperty(
                        "setPercent",
                        JSPropertyDescriptor(
                            get =
                                fun(__this: Any?): Any? {
                                    return { __a0: android_view_View, __a1: Double ->
                                        org_nativescript_widgets_ViewHelper.setMaxHeightPercent(
                                            __a0,
                                            __a1.toFloat(),
                                        )
                                        Unit
                                    }
                                },
                            enumerable = true,
                            configurable = true,
                        ),
                    )
                    __o_10
                }
            )
        } catch (__e: Throwable) {
            jsReportThrown(__e)
        }
    }
}
