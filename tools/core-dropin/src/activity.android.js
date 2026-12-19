import '../../globals/index.js';
import { Application, setActivityCallbacks } from '../../index.js';

/**
 * NOTE: Keep pure ES5 `AppCompatActivity.extend('com.tns.NativeScriptActivity', ...)`
 * so `@nativescript/android`'s Static Binding Generator (`runSbg`) emits
 * `com.tns.NativeScriptActivity.java` without requiring `@NativeClass` transforms.
 */
if (typeof androidx !== 'undefined' && androidx.appcompat && androidx.appcompat.app && androidx.appcompat.app.AppCompatActivity) {
  var superProto = androidx.appcompat.app.AppCompatActivity.prototype;
  androidx.appcompat.app.AppCompatActivity.extend('com.tns.NativeScriptActivity', {
    init: function () {
      // init must at least be defined
    },
    onCreate: function (savedInstanceState) {
      if (Application.android && typeof Application.android.init === 'function') {
        Application.android.init(this.getApplication());
      }
      this.isNativeScriptActivity = true;
      if (!this._callbacks) {
        setActivityCallbacks(this);
      }
      this._callbacks.onCreate(this, savedInstanceState, this.getIntent(), superProto.onCreate);
    },
    onNewIntent: function (intent) {
      this._callbacks.onNewIntent(this, intent, superProto.setIntent, superProto.onNewIntent);
    },
    onSaveInstanceState: function (outState) {
      this._callbacks.onSaveInstanceState(this, outState, superProto.onSaveInstanceState);
    },
    onStart: function () {
      this._callbacks.onStart(this, superProto.onStart);
    },
    onStop: function () {
      this._callbacks.onStop(this, superProto.onStop);
    },
    onDestroy: function () {
      this._callbacks.onDestroy(this, superProto.onDestroy);
    },
    onPostResume: function () {
      this._callbacks.onPostResume(this, superProto.onPostResume);
    },
    onBackPressed: function () {
      this._callbacks.onBackPressed(this, superProto.onBackPressed);
    },
    onRequestPermissionsResult: function (requestCode, permissions, grantResults) {
      this._callbacks.onRequestPermissionsResult(this, requestCode, permissions, grantResults, undefined);
    },
    onActivityResult: function (requestCode, resultCode, data) {
      this._callbacks.onActivityResult(this, requestCode, resultCode, data, superProto.onActivityResult);
    },
  });
}
