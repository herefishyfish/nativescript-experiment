package org.nativescript.experiment

import android.graphics.drawable.ColorDrawable
import android.os.Bundle
import android.util.Log
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * Minimal launcher Activity hosting `@ns-experiment`'s edge-to-edge `FrameLayout` root container.
 * `com.tns.NativeScriptApplication` boots `@nativescript/android@9.1.3`'s V8 runtime in
 * `Application.onCreate()`, and this Activity attaches the root Android View tree to the window,
 * applies system bar insets, tracks usable dp viewport dimensions, and routes Back navigation.
 */
class NsExperimentMainActivity : AppCompatActivity() {
    companion object {
        private const val CANVAS_BG_COLOR = 0xFF0F172A.toInt()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.setBackgroundDrawable(ColorDrawable(CANVAS_BG_COLOR))
        @Suppress("DEPRECATION")
        run {
            window.statusBarColor = CANVAS_BG_COLOR
            window.navigationBarColor = CANVAS_BG_COLOR
        }
        val insetsController = WindowInsetsControllerCompat(window, window.decorView)
        insetsController.isAppearanceLightStatusBars = false
        insetsController.isAppearanceLightNavigationBars = false

        val runtime = NsAndroidRuntime.getInstance(applicationContext)
        val container = runtime.attachRootContainer(this)
        container.setBackgroundColor(CANVAS_BG_COLOR)
        container.clipToPadding = true
        container.clipChildren = true

        ViewCompat.setOnApplyWindowInsetsListener(container) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout() or
                    WindowInsetsCompat.Type.ime(),
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            windowInsets
        }
        ViewCompat.requestApplyInsets(container)

        container.addOnLayoutChangeListener { v, _, _, _, _, _, _, _, _ ->
            v.post {
                val usableWidthPx = (v.width - v.paddingLeft - v.paddingRight).coerceAtLeast(0)
                val usableHeightPx = (v.height - v.paddingTop - v.paddingBottom).coerceAtLeast(0)
                if (usableWidthPx > 0 && usableHeightPx > 0) {
                    val density = v.resources.displayMetrics.density.coerceAtLeast(1f)
                    runtime.updateViewportSizeDp(
                        usableWidthPx / density,
                        usableHeightPx / density,
                    )
                }
            }
        }

        val backCallback = object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!runtime.dispatchBackPressed()) {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                    isEnabled = true
                }
            }
        }
        onBackPressedDispatcher.addCallback(this, backCallback)

        Log.i(
            NsAndroidRuntime.VERIFY_TAG,
            "[NS_EXPERIMENT_ANDROID_VERIFY] ACTIVITY_ATTACHED children=${container.childCount} nodes=${runtime.getNodeCount()} backends=${runtime.getRegisteredBackendNames().joinToString(",")}",
        )
    }
}
