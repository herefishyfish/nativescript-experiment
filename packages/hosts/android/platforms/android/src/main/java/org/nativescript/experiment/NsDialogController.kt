package org.nativescript.experiment

import android.app.Activity
import android.os.Handler
import android.widget.EditText
import android.widget.FrameLayout
import androidx.appcompat.app.AlertDialog
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Native Android Alert/Confirm/Prompt/Action dialog controller backed by `AlertDialog`.
 */
internal class NsDialogController(
    private val mainHandler: Handler,
    private val getHostActivity: () -> Activity?,
    private val getDensity: () -> Float,
) {
    private fun resolveDialogActivity(): Activity? {
        val act = getHostActivity() ?: return null
        if (act.isFinishing || act.isDestroyed) return null
        return act
    }

    fun showAlertDialog(
        title: String,
        message: String,
        okButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("ok")
                return@post
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("ok")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("ok") }
            builder.setOnDismissListener { deliver("ok") }
            builder.show()
        }
    }

    fun showConfirmDialog(
        title: String,
        message: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("false")
                return@post
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("true")
                dialog.dismiss()
            }
            builder.setNegativeButton(cancelButtonText.ifEmpty { "Cancel" }) { dialog, _ ->
                deliver("false")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("false") }
            builder.setOnDismissListener { deliver("false") }
            builder.show()
        }
    }

    fun showPromptDialog(
        title: String,
        message: String,
        defaultText: String,
        okButtonText: String,
        cancelButtonText: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver("0:")
                return@post
            }
            val d = getDensity()
            val padH = (20f * d).roundToInt()
            val padV = (8f * d).roundToInt()
            val input = EditText(activity).apply {
                setText(defaultText)
                setSelection(defaultText.length)
                isSingleLine = true
            }
            val wrapper = FrameLayout(activity).apply {
                setPadding(padH, padV, padH, padV)
                addView(
                    input,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                    ),
                )
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setView(wrapper)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                val text = input.text?.toString() ?: ""
                deliver("1:$text")
                dialog.dismiss()
            }
            builder.setNegativeButton(cancelButtonText.ifEmpty { "Cancel" }) { dialog, _ ->
                deliver("0:")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("0:") }
            builder.setOnDismissListener { deliver("0:") }
            builder.show()
        }
    }

    fun showActionDialog(
        title: String,
        message: String,
        cancelButtonText: String,
        actionsEncoded: String,
        callback: NsDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        val cancelText = cancelButtonText.ifEmpty { "Cancel" }
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        mainHandler.post {
            val activity = resolveDialogActivity()
            if (activity == null) {
                deliver(cancelText)
                return@post
            }
            val items = if (actionsEncoded.isEmpty()) {
                emptyArray()
            } else {
                actionsEncoded.split('\u001F').toTypedArray()
            }
            val builder = AlertDialog.Builder(activity)
            val heading = title.ifEmpty { message }
            if (heading.isNotEmpty()) builder.setTitle(heading)
            if (items.isNotEmpty()) {
                builder.setItems(items) { dialog, which ->
                    val chosen = items.getOrNull(which) ?: cancelText
                    deliver(chosen)
                    dialog.dismiss()
                }
            } else if (message.isNotEmpty() && title.isNotEmpty()) {
                builder.setMessage(message)
            }
            builder.setNegativeButton(cancelText) { dialog, _ ->
                deliver(cancelText)
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver(cancelText) }
            builder.setOnDismissListener { deliver(cancelText) }
            builder.show()
        }
    }
}
