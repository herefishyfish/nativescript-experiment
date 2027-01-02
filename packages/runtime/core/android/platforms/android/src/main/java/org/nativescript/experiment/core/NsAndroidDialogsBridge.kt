package org.nativescript.experiment.core

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.content.ContextWrapper
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import java.lang.ref.WeakReference
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Callback invoked when an Android native dialog completes or is dismissed.
 */
interface NsAndroidDialogCallback {
    fun onResult(payload: String)
}

/**
 * Android SDK dialog bridge using [AlertDialog.Builder] dispatched on the main UI [Looper].
 *
 * Supports `alert`, `confirm`, `prompt`, `login`, and `action` with exactly-once callback
 * delivery even when canceled, dismissed, or invoked without an active [Activity].
 */
object NsAndroidDialogsBridge {
    private const val FIELD_SEPARATOR = '\u001F'
    private val mainHandler = Handler(Looper.getMainLooper())

    @Volatile
    private var currentActivityRef: WeakReference<Activity>? = null

    @JvmStatic
    fun setCurrentActivity(activity: Activity?) {
        currentActivityRef = if (activity != null) WeakReference(activity) else null
    }

    private fun runOnMainLooper(block: () -> Unit) {
        if (Looper.myLooper() == Looper.getMainLooper()) {
            block()
        } else {
            mainHandler.post(block)
        }
    }

    private fun unwrapActivity(context: Context?): Activity? {
        var current = context
        while (current is ContextWrapper) {
            if (current is Activity) {
                return current
            }
            current = current.baseContext
        }
        return current as? Activity
    }

    private fun resolveActivity(context: Context?): Activity? {
        val candidate = unwrapActivity(context) ?: currentActivityRef?.get() ?: return null
        if (candidate.isFinishing || candidate.isDestroyed) {
            return null
        }
        return candidate
    }

    private fun dpToPx(activity: Activity, dp: Float): Int {
        val density = activity.resources?.displayMetrics?.density ?: 1f
        return (dp * density).roundToInt()
    }

    private fun resolveInputTypeFlags(inputTypeName: String, capitalizationName: String): Int {
        var flags = when (inputTypeName.lowercase()) {
            "password" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            "email" -> InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
            "number" -> InputType.TYPE_CLASS_NUMBER
            "decimal" -> InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_FLAG_DECIMAL
            "phone" -> InputType.TYPE_CLASS_PHONE
            else -> InputType.TYPE_CLASS_TEXT
        }
        if ((flags and InputType.TYPE_MASK_CLASS) == InputType.TYPE_CLASS_TEXT) {
            flags = when (capitalizationName.lowercase()) {
                "all" -> flags or InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS
                "sentences" -> flags or InputType.TYPE_TEXT_FLAG_CAP_SENTENCES
                "words" -> flags or InputType.TYPE_TEXT_FLAG_CAP_WORDS
                else -> flags
            }
        }
        return flags
    }

    @JvmStatic
    fun alert(
        context: Context?,
        title: String,
        message: String,
        okButtonText: String,
        cancelable: Boolean,
        callback: NsAndroidDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        runOnMainLooper {
            val activity = resolveActivity(context)
            if (activity == null) {
                deliver("ok")
                return@runOnMainLooper
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setCancelable(cancelable)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("ok")
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver("ok") }
            builder.setOnDismissListener { deliver("ok") }
            builder.show()
        }
    }

    @JvmStatic
    fun confirm(
        context: Context?,
        title: String,
        message: String,
        okButtonText: String,
        cancelButtonText: String,
        neutralButtonText: String,
        cancelable: Boolean,
        callback: NsAndroidDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        runOnMainLooper {
            val activity = resolveActivity(context)
            if (activity == null) {
                deliver("false")
                return@runOnMainLooper
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setCancelable(cancelable)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                deliver("true")
                dialog.dismiss()
            }
            builder.setNegativeButton(cancelButtonText.ifEmpty { "Cancel" }) { dialog, _ ->
                deliver("false")
                dialog.dismiss()
            }
            if (neutralButtonText.isNotEmpty()) {
                builder.setNeutralButton(neutralButtonText) { dialog, _ ->
                    deliver("neutral")
                    dialog.dismiss()
                }
            }
            builder.setOnCancelListener { deliver("false") }
            builder.setOnDismissListener { deliver("false") }
            builder.show()
        }
    }

    @JvmStatic
    fun prompt(
        context: Context?,
        title: String,
        message: String,
        defaultText: String,
        okButtonText: String,
        cancelButtonText: String,
        inputTypeName: String,
        capitalizationTypeName: String,
        cancelable: Boolean,
        callback: NsAndroidDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        runOnMainLooper {
            val activity = resolveActivity(context)
            if (activity == null) {
                deliver("0:")
                return@runOnMainLooper
            }
            val padH = dpToPx(activity, 20f)
            val padV = dpToPx(activity, 8f)
            val input = EditText(activity).apply {
                inputType = resolveInputTypeFlags(inputTypeName, capitalizationTypeName)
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
            builder.setCancelable(cancelable)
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

    @JvmStatic
    fun login(
        context: Context?,
        title: String,
        message: String,
        userName: String,
        password: String,
        userNameHint: String,
        passwordHint: String,
        okButtonText: String,
        cancelButtonText: String,
        cancelable: Boolean,
        callback: NsAndroidDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        runOnMainLooper {
            val activity = resolveActivity(context)
            if (activity == null) {
                deliver("0:")
                return@runOnMainLooper
            }
            val padH = dpToPx(activity, 20f)
            val padV = dpToPx(activity, 8f)
            val userInput = EditText(activity).apply {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS
                if (userNameHint.isNotEmpty()) hint = userNameHint
                setText(userName)
                setSelection(userName.length)
                isSingleLine = true
            }
            val passwordInput = EditText(activity).apply {
                inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
                if (passwordHint.isNotEmpty()) hint = passwordHint
                setText(password)
                setSelection(password.length)
                isSingleLine = true
            }
            val container = LinearLayout(activity).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(padH, padV, padH, padV)
                addView(
                    userInput,
                    LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                    ),
                )
                addView(
                    passwordInput,
                    LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT,
                    ),
                )
            }
            val builder = AlertDialog.Builder(activity)
            if (title.isNotEmpty()) builder.setTitle(title)
            if (message.isNotEmpty()) builder.setMessage(message)
            builder.setCancelable(cancelable)
            builder.setView(container)
            builder.setPositiveButton(okButtonText.ifEmpty { "OK" }) { dialog, _ ->
                val user = userInput.text?.toString() ?: ""
                val pass = passwordInput.text?.toString() ?: ""
                deliver("1:$user$FIELD_SEPARATOR$pass")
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

    @JvmStatic
    fun action(
        context: Context?,
        title: String,
        message: String,
        cancelButtonText: String,
        actionsEncoded: String,
        cancelable: Boolean,
        callback: NsAndroidDialogCallback,
    ) {
        val delivered = AtomicBoolean(false)
        val cancelLabel = cancelButtonText.ifEmpty { "Cancel" }
        fun deliver(payload: String) {
            if (delivered.compareAndSet(false, true)) {
                callback.onResult(payload)
            }
        }
        runOnMainLooper {
            val activity = resolveActivity(context)
            if (activity == null) {
                deliver(cancelLabel)
                return@runOnMainLooper
            }
            val items = if (actionsEncoded.isEmpty()) {
                emptyArray()
            } else {
                actionsEncoded.split(FIELD_SEPARATOR).toTypedArray()
            }
            val builder = AlertDialog.Builder(activity)
            val heading = title.ifEmpty { message }
            if (heading.isNotEmpty()) builder.setTitle(heading)
            builder.setCancelable(cancelable)
            if (items.isNotEmpty()) {
                builder.setItems(items) { dialog, which ->
                    val chosen = items.getOrNull(which) ?: cancelLabel
                    deliver(chosen)
                    dialog.dismiss()
                }
            } else if (message.isNotEmpty() && title.isNotEmpty()) {
                builder.setMessage(message)
            }
            builder.setNegativeButton(cancelLabel) { dialog, _ ->
                deliver(cancelLabel)
                dialog.dismiss()
            }
            builder.setOnCancelListener { deliver(cancelLabel) }
            builder.setOnDismissListener { deliver(cancelLabel) }
            builder.show()
        }
    }
}
