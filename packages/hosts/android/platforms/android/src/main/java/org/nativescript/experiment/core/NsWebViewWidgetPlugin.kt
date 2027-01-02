package org.nativescript.experiment.core

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.os.Build
import android.view.View
import android.view.ViewGroup
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject
import org.nativescript.experiment.NsAndroidRuntime
import org.nativescript.experiment.NsWidgetPlugin
import org.nativescript.experiment.NsWireRegistry

/**
 * Universal zero-opcode Android WebView plugin registering `"ns/WebView"` backed by a real
 * native `android.webkit.WebView`.
 *
 * Props: `src` (URL), `html` (inline HTML), `javascriptEnabled`, `goBack`, `goForward`, `reload`.
 * Events: `"loadStarted"` (URL), `"loadFinished"` (URL), `"loadError"` (JSON `{url,code,message}`).
 */
class NsWebViewWidgetPlugin : NsWidgetPlugin {
    companion object {
        const val WIDGET_WEB_VIEW = "ns/WebView"

        private const val TAG_KEY_WEB_VIEW_STATE = 0x7F0C1004
    }

    private class WebViewState(
        val nodeId: Int,
        var lastSrc: String? = null,
        var lastHtml: String? = null,
        var lastGoBackSeq: Int = 0,
        var lastGoForwardSeq: Int = 0,
        var lastReloadSeq: Int = 0,
        var destroyed: Boolean = false,
    )

    override val pluginName: String = "core-web-view"

    @SuppressLint("SetJavaScriptEnabled")
    override fun register(registry: NsWireRegistry) {
        registry.registerWidget(WIDGET_WEB_VIEW) {
            create { ctx, nodeId, _ ->
                val state = WebViewState(nodeId = nodeId)
                val webCtx = NsAndroidRuntime.getInstanceOrNull()?.getActivity() ?: ctx
                WebView(webCtx).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.loadWithOverviewMode = true
                    settings.useWideViewPort = true
                    settings.builtInZoomControls = false
                    settings.displayZoomControls = false
                    setTag(TAG_KEY_WEB_VIEW_STATE, state)

                    webViewClient = object : WebViewClient() {
                        override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                            super.onPageStarted(view, url, favicon)
                            if (!state.destroyed) {
                                emitValueEvent(nodeId, "loadStarted", url ?: "")
                            }
                        }

                        override fun onPageFinished(view: WebView?, url: String?) {
                            super.onPageFinished(view, url)
                            if (!state.destroyed) {
                                emitValueEvent(nodeId, "loadFinished", url ?: "")
                            }
                        }

                        override fun onReceivedError(
                            view: WebView?,
                            request: WebResourceRequest?,
                            error: WebResourceError?,
                        ) {
                            super.onReceivedError(view, request, error)
                            if (state.destroyed) return
                            if (request != null && !request.isForMainFrame) return
                            val payload = JSONObject().apply {
                                put("url", request?.url?.toString() ?: "")
                                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && error != null) {
                                    put("code", error.errorCode)
                                    put("message", error.description?.toString() ?: "WebView load error")
                                } else {
                                    put("code", -1)
                                    put("message", "WebView load error")
                                }
                            }
                            emitValueEvent(nodeId, "loadError", payload.toString())
                        }

                        @Suppress("DEPRECATION")
                        override fun onReceivedError(
                            view: WebView?,
                            errorCode: Int,
                            description: String?,
                            failingUrl: String?,
                        ) {
                            super.onReceivedError(view, errorCode, description, failingUrl)
                            if (state.destroyed || Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) return
                            val payload = JSONObject().apply {
                                put("url", failingUrl ?: "")
                                put("code", errorCode)
                                put("message", description ?: "WebView load error")
                            }
                            emitValueEvent(nodeId, "loadError", payload.toString())
                        }
                    }
                }
            }

            onStrProp("src") { view, url ->
                val wv = view as? WebView ?: return@onStrProp
                val state = stateOf(view) ?: return@onStrProp
                val trimmed = url.trim()
                if (trimmed.isEmpty() || trimmed == state.lastSrc) return@onStrProp
                state.lastSrc = trimmed
                state.lastHtml = null
                wv.loadUrl(trimmed)
            }

            onStrProp("html") { view, html ->
                val wv = view as? WebView ?: return@onStrProp
                val state = stateOf(view) ?: return@onStrProp
                if (html == state.lastHtml) return@onStrProp
                state.lastHtml = html
                state.lastSrc = null
                wv.loadDataWithBaseURL("about:blank", html, "text/html", "utf-8", null)
            }

            onBoolProp("javascriptEnabled") { view, enabled ->
                val wv = view as? WebView ?: return@onBoolProp
                wv.settings.javaScriptEnabled = enabled
            }

            onI32Prop("goBack") { view, seq ->
                val wv = view as? WebView ?: return@onI32Prop
                val state = stateOf(view) ?: return@onI32Prop
                if (seq != 0 && seq != state.lastGoBackSeq) {
                    state.lastGoBackSeq = seq
                    if (wv.canGoBack()) {
                        wv.goBack()
                    }
                }
            }

            onI32Prop("goForward") { view, seq ->
                val wv = view as? WebView ?: return@onI32Prop
                val state = stateOf(view) ?: return@onI32Prop
                if (seq != 0 && seq != state.lastGoForwardSeq) {
                    state.lastGoForwardSeq = seq
                    if (wv.canGoForward()) {
                        wv.goForward()
                    }
                }
            }

            onI32Prop("reload") { view, seq ->
                val wv = view as? WebView ?: return@onI32Prop
                val state = stateOf(view) ?: return@onI32Prop
                if (seq != 0 && seq != state.lastReloadSeq) {
                    state.lastReloadSeq = seq
                    wv.reload()
                }
            }

            onDestroy { view: View ->
                val state = stateOf(view)
                state?.destroyed = true
                val wv = view as? WebView
                if (wv != null) {
                    try {
                        wv.stopLoading()
                        wv.webViewClient = WebViewClient()
                        (wv.parent as? ViewGroup)?.removeView(wv)
                        wv.destroy()
                    } catch (_: Throwable) {
                        // Ignore teardown errors during Activity destruction.
                    }
                }
                view.setTag(TAG_KEY_WEB_VIEW_STATE, null)
            }
        }
    }

    private fun stateOf(view: View): WebViewState? {
        return view.getTag(TAG_KEY_WEB_VIEW_STATE) as? WebViewState
    }
}
