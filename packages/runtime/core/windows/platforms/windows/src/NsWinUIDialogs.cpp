#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif

#include <windows.h>

#ifdef GetCurrentTime
#undef GetCurrentTime
#endif

#if defined(__has_include) && !defined(NS_DISABLE_WINUI_DIALOGS)
#if __has_include(<winrt/Microsoft.UI.Xaml.Controls.h>)
#define NS_HAS_WINUI3_CONTENT_DIALOG 1
#include <winrt/base.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Foundation.Collections.h>
#include <winrt/Microsoft.UI.Xaml.h>
#include <winrt/Microsoft.UI.Xaml.Controls.h>
#include <winrt/Microsoft.UI.Xaml.Controls.Primitives.h>
#endif
#endif

#include "NsWin32CoreServices.h"

#include <atomic>
#include <cwctype>
#include <string>
#include <vector>

namespace ns::core::win32 {

namespace {

std::atomic<void*> gActiveXamlRootAbi{nullptr};

std::wstring readEnvVarW(const wchar_t* name) {
  wchar_t buf[256]{};
  const DWORD len = GetEnvironmentVariableW(name, buf, static_cast<DWORD>(std::size(buf)));
  if (len == 0) {
    return {};
  }
  if (len < std::size(buf)) {
    return std::wstring(buf, len);
  }
  std::wstring big(static_cast<size_t>(len) + 1, L'\0');
  const DWORD copied = GetEnvironmentVariableW(name, &big[0], static_cast<DWORD>(big.size()));
  big.resize(copied);
  return big;
}

bool isTruthyEnvVar(const wchar_t* name) {
  std::wstring val = readEnvVarW(name);
  if (val.empty()) {
    return false;
  }
  for (auto& ch : val) {
    ch = static_cast<wchar_t>(std::towlower(ch));
  }
  return val != L"0" && val != L"false" && val != L"off" && val != L"no";
}

bool isNonEmptyEnvVar(const wchar_t* name) {
  return !readEnvVarW(name).empty();
}

#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
namespace mux = winrt::Microsoft::UI::Xaml;
namespace muxc = winrt::Microsoft::UI::Xaml::Controls;

winrt::hstring toHString(const std::string& utf8) {
  return winrt::hstring(utf8ToWide(utf8));
}

std::string fromHString(const winrt::hstring& hs) {
  return wideToUtf8(hs.c_str(), hs.size());
}

bool attachXamlRoot(muxc::ContentDialog& dialog) {
  void* rawAbi = gActiveXamlRootAbi.load(std::memory_order_acquire);
  if (rawAbi == nullptr) {
    return false;
  }
  mux::XamlRoot root{nullptr};
  winrt::copy_from_abi(root, rawAbi);
  if (!root) {
    return false;
  }
  dialog.XamlRoot(root);
  return true;
}
#endif

} // namespace

// -----------------------------------------------------------------------------
// Headless / Zero-Focus-Steal Guard
// -----------------------------------------------------------------------------

bool isDialogsHeadlessOrNoActivate() {
  if (isTruthyEnvVar(L"NS_NO_ACTIVATE")) {
    return true;
  }
  if (isNonEmptyEnvVar(L"DYAD_SELFTEST_OUT")) {
    return true;
  }
  if (isTruthyEnvVar(L"NS_HEADLESS_DIALOGS")) {
    return true;
  }
  if (gActiveXamlRootAbi.load(std::memory_order_acquire) == nullptr) {
    return true;
  }
  return false;
}

void setActiveXamlRootAbi(void* xamlRootAbi) {
  gActiveXamlRootAbi.store(xamlRootAbi, std::memory_order_release);
}

void* getActiveXamlRootAbi() {
  return gActiveXamlRootAbi.load(std::memory_order_acquire);
}

// -----------------------------------------------------------------------------
// WinUI 3 ContentDialog Helpers (Strictly Guarded Against Focus Steal)
// -----------------------------------------------------------------------------

void showAlertDialog(const AlertRequest& req) {
  if (isDialogsHeadlessOrNoActivate()) {
    return;
  }
#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
  try {
    muxc::ContentDialog dialog;
    if (!attachXamlRoot(dialog)) {
      return;
    }
    if (!req.title.empty()) {
      dialog.Title(winrt::box_value(toHString(req.title)));
    }
    muxc::TextBlock msg;
    msg.Text(toHString(req.message));
    msg.TextWrapping(mux::TextWrapping::Wrap);
    dialog.Content(msg);
    dialog.CloseButtonText(toHString(req.okButtonText.empty() ? "OK" : req.okButtonText));
    dialog.DefaultButton(muxc::ContentDialogButton::Close);
    (void)dialog.ShowAsync().get();
  } catch (...) {
  }
#else
  (void)req;
#endif
}

bool showConfirmDialog(const ConfirmRequest& req) {
  if (isDialogsHeadlessOrNoActivate()) {
    return false;
  }
#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
  try {
    muxc::ContentDialog dialog;
    if (!attachXamlRoot(dialog)) {
      return false;
    }
    if (!req.title.empty()) {
      dialog.Title(winrt::box_value(toHString(req.title)));
    }
    muxc::TextBlock msg;
    msg.Text(toHString(req.message));
    msg.TextWrapping(mux::TextWrapping::Wrap);
    dialog.Content(msg);
    dialog.PrimaryButtonText(toHString(req.okButtonText.empty() ? "OK" : req.okButtonText));
    if (!req.neutralButtonText.empty()) {
      dialog.SecondaryButtonText(toHString(req.neutralButtonText));
    }
    dialog.CloseButtonText(
        toHString(req.cancelButtonText.empty() ? "Cancel" : req.cancelButtonText));
    dialog.DefaultButton(muxc::ContentDialogButton::Primary);
    const auto res = dialog.ShowAsync().get();
    return res == muxc::ContentDialogResult::Primary;
  } catch (...) {
    return false;
  }
#else
  (void)req;
  return false;
#endif
}

PromptResponse showPromptDialog(const PromptRequest& req) {
  PromptResponse fallback;
  fallback.result = false;
  fallback.text = req.defaultText;
  if (isDialogsHeadlessOrNoActivate()) {
    return fallback;
  }
#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
  try {
    muxc::ContentDialog dialog;
    if (!attachXamlRoot(dialog)) {
      return fallback;
    }
    if (!req.title.empty()) {
      dialog.Title(winrt::box_value(toHString(req.title)));
    }
    muxc::StackPanel panel;
    panel.Spacing(8.0);
    if (!req.message.empty()) {
      muxc::TextBlock msg;
      msg.Text(toHString(req.message));
      msg.TextWrapping(mux::TextWrapping::Wrap);
      panel.Children().Append(msg);
    }

    const bool isPassword = req.inputType == "password";
    muxc::TextBox textBox{nullptr};
    muxc::PasswordBox passwordBox{nullptr};
    if (isPassword) {
      passwordBox = muxc::PasswordBox();
      passwordBox.Password(toHString(req.defaultText));
      panel.Children().Append(passwordBox);
    } else {
      textBox = muxc::TextBox();
      textBox.Text(toHString(req.defaultText));
      panel.Children().Append(textBox);
    }

    dialog.Content(panel);
    dialog.PrimaryButtonText(toHString(req.okButtonText.empty() ? "OK" : req.okButtonText));
    dialog.CloseButtonText(
        toHString(req.cancelButtonText.empty() ? "Cancel" : req.cancelButtonText));
    dialog.DefaultButton(muxc::ContentDialogButton::Primary);

    const auto res = dialog.ShowAsync().get();
    if (res == muxc::ContentDialogResult::Primary) {
      PromptResponse out;
      out.result = true;
      out.text = isPassword ? fromHString(passwordBox.Password()) : fromHString(textBox.Text());
      return out;
    }
    return fallback;
  } catch (...) {
    return fallback;
  }
#else
  return fallback;
#endif
}

LoginResponse showLoginDialog(const LoginRequest& req) {
  LoginResponse fallback;
  fallback.result = false;
  fallback.userName = req.userName;
  fallback.password = req.password;
  if (isDialogsHeadlessOrNoActivate()) {
    return fallback;
  }
#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
  try {
    muxc::ContentDialog dialog;
    if (!attachXamlRoot(dialog)) {
      return fallback;
    }
    if (!req.title.empty()) {
      dialog.Title(winrt::box_value(toHString(req.title)));
    }
    muxc::StackPanel panel;
    panel.Spacing(8.0);
    if (!req.message.empty()) {
      muxc::TextBlock msg;
      msg.Text(toHString(req.message));
      msg.TextWrapping(mux::TextWrapping::Wrap);
      panel.Children().Append(msg);
    }

    muxc::TextBox userBox;
    userBox.PlaceholderText(toHString(req.userNameHint.empty() ? "Username" : req.userNameHint));
    userBox.Text(toHString(req.userName));
    panel.Children().Append(userBox);

    muxc::PasswordBox passBox;
    passBox.PlaceholderText(toHString(req.passwordHint.empty() ? "Password" : req.passwordHint));
    passBox.Password(toHString(req.password));
    panel.Children().Append(passBox);

    dialog.Content(panel);
    dialog.PrimaryButtonText(toHString(req.okButtonText.empty() ? "OK" : req.okButtonText));
    dialog.CloseButtonText(
        toHString(req.cancelButtonText.empty() ? "Cancel" : req.cancelButtonText));
    dialog.DefaultButton(muxc::ContentDialogButton::Primary);

    const auto res = dialog.ShowAsync().get();
    if (res == muxc::ContentDialogResult::Primary) {
      LoginResponse out;
      out.result = true;
      out.userName = fromHString(userBox.Text());
      out.password = fromHString(passBox.Password());
      return out;
    }
    return fallback;
  } catch (...) {
    return fallback;
  }
#else
  return fallback;
#endif
}

std::string showActionDialog(const ActionRequest& req) {
  const std::string cancelText = req.cancelButtonText.empty() ? "Cancel" : req.cancelButtonText;
  if (isDialogsHeadlessOrNoActivate()) {
    return cancelText;
  }
#if defined(NS_HAS_WINUI3_CONTENT_DIALOG)
  try {
    muxc::ContentDialog dialog;
    if (!attachXamlRoot(dialog)) {
      return cancelText;
    }
    if (!req.title.empty()) {
      dialog.Title(winrt::box_value(toHString(req.title)));
    }
    muxc::StackPanel panel;
    panel.Spacing(8.0);
    if (!req.message.empty()) {
      muxc::TextBlock msg;
      msg.Text(toHString(req.message));
      msg.TextWrapping(mux::TextWrapping::Wrap);
      panel.Children().Append(msg);
    }

    muxc::ListView list;
    list.SelectionMode(muxc::ListViewSelectionMode::Single);
    for (const auto& act : req.actions) {
      list.Items().Append(winrt::box_value(toHString(act)));
    }
    if (!req.actions.empty()) {
      list.SelectedIndex(0);
    }
    panel.Children().Append(list);

    dialog.Content(panel);
    if (!req.actions.empty()) {
      dialog.PrimaryButtonText(L"OK");
      dialog.DefaultButton(muxc::ContentDialogButton::Primary);
    }
    dialog.CloseButtonText(toHString(cancelText));

    const auto res = dialog.ShowAsync().get();
    if (res == muxc::ContentDialogResult::Primary) {
      const int32_t idx = list.SelectedIndex();
      if (idx >= 0 && static_cast<size_t>(idx) < req.actions.size()) {
        return req.actions[static_cast<size_t>(idx)];
      }
    }
    return cancelText;
  } catch (...) {
    return cancelText;
  }
#else
  return cancelText;
#endif
}

// -----------------------------------------------------------------------------
// N-API Registration: globalThis.__nsDialogs (DialogAdapter)
// -----------------------------------------------------------------------------

#if defined(NS_WIN32_CORE_HAS_NAPI)
namespace {

std::string readOptionalStringProp(napi_env env, napi_value obj, const char* name,
                                   const std::string& fallback = {}) {
  if (obj == nullptr) {
    return fallback;
  }
  bool has = false;
  if (napi_has_named_property(env, obj, name, &has) != napi_ok || !has) {
    return fallback;
  }
  napi_value prop = nullptr;
  if (napi_get_named_property(env, obj, name, &prop) != napi_ok || prop == nullptr) {
    return fallback;
  }
  napi_valuetype vt = napi_undefined;
  if (napi_typeof(env, prop, &vt) != napi_ok || vt != napi_string) {
    return fallback;
  }
  size_t len = 0;
  if (napi_get_value_string_utf8(env, prop, nullptr, 0, &len) != napi_ok) {
    return fallback;
  }
  std::string out(len, '\0');
  if (len > 0) {
    size_t copied = 0;
    napi_get_value_string_utf8(env, prop, &out[0], len + 1, &copied);
  }
  return out;
}

napi_value resolvedPromise(napi_env env, napi_value val) {
  napi_deferred deferred = nullptr;
  napi_value promise = nullptr;
  if (napi_create_promise(env, &deferred, &promise) != napi_ok) {
    return nullptr;
  }
  napi_resolve_deferred(env, deferred, val);
  return promise;
}

napi_value napiDialogsAlert(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  AlertRequest req;
  if (argc >= 1) {
    req.title = readOptionalStringProp(env, argv[0], "title");
    req.message = readOptionalStringProp(env, argv[0], "message");
    req.okButtonText = readOptionalStringProp(env, argv[0], "okButtonText", "OK");
  }
  showAlertDialog(req);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return resolvedPromise(env, undef);
}

napi_value napiDialogsConfirm(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  ConfirmRequest req;
  if (argc >= 1) {
    req.title = readOptionalStringProp(env, argv[0], "title");
    req.message = readOptionalStringProp(env, argv[0], "message");
    req.okButtonText = readOptionalStringProp(env, argv[0], "okButtonText", "OK");
    req.cancelButtonText = readOptionalStringProp(env, argv[0], "cancelButtonText", "Cancel");
    req.neutralButtonText = readOptionalStringProp(env, argv[0], "neutralButtonText");
  }
  const bool confirmed = showConfirmDialog(req);
  napi_value out = nullptr;
  napi_get_boolean(env, confirmed, &out);
  return resolvedPromise(env, out);
}

napi_value napiDialogsPrompt(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  PromptRequest req;
  if (argc >= 1) {
    req.title = readOptionalStringProp(env, argv[0], "title");
    req.message = readOptionalStringProp(env, argv[0], "message");
    req.defaultText = readOptionalStringProp(env, argv[0], "defaultText");
    req.okButtonText = readOptionalStringProp(env, argv[0], "okButtonText", "OK");
    req.cancelButtonText = readOptionalStringProp(env, argv[0], "cancelButtonText", "Cancel");
    req.inputType = readOptionalStringProp(env, argv[0], "inputType", "text");
  }
  const PromptResponse res = showPromptDialog(req);
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value resV = nullptr;
  napi_value textV = nullptr;
  napi_get_boolean(env, res.result, &resV);
  napi_create_string_utf8(env, res.text.data(), res.text.size(), &textV);
  napi_set_named_property(env, obj, "result", resV);
  napi_set_named_property(env, obj, "text", textV);
  return resolvedPromise(env, obj);
}

napi_value napiDialogsLogin(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  LoginRequest req;
  if (argc >= 1) {
    req.title = readOptionalStringProp(env, argv[0], "title", "Login");
    req.message = readOptionalStringProp(env, argv[0], "message");
    req.userNameHint = readOptionalStringProp(env, argv[0], "userNameHint", "Username");
    req.passwordHint = readOptionalStringProp(env, argv[0], "passwordHint", "Password");
    req.userName = readOptionalStringProp(env, argv[0], "userName");
    if (req.userName.empty()) {
      req.userName = readOptionalStringProp(env, argv[0], "username");
    }
    req.password = readOptionalStringProp(env, argv[0], "password");
    req.okButtonText = readOptionalStringProp(env, argv[0], "okButtonText", "OK");
    req.cancelButtonText = readOptionalStringProp(env, argv[0], "cancelButtonText", "Cancel");
  }
  const LoginResponse res = showLoginDialog(req);
  napi_value obj = nullptr;
  napi_create_object(env, &obj);
  napi_value resV = nullptr;
  napi_value userV = nullptr;
  napi_value passV = nullptr;
  napi_get_boolean(env, res.result, &resV);
  napi_create_string_utf8(env, res.userName.data(), res.userName.size(), &userV);
  napi_create_string_utf8(env, res.password.data(), res.password.size(), &passV);
  napi_set_named_property(env, obj, "result", resV);
  napi_set_named_property(env, obj, "userName", userV);
  napi_set_named_property(env, obj, "password", passV);
  return resolvedPromise(env, obj);
}

napi_value napiDialogsAction(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1]{};
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  ActionRequest req;
  if (argc >= 1) {
    req.title = readOptionalStringProp(env, argv[0], "title");
    req.message = readOptionalStringProp(env, argv[0], "message");
    req.cancelButtonText = readOptionalStringProp(env, argv[0], "cancelButtonText", "Cancel");
    bool hasActions = false;
    if (napi_has_named_property(env, argv[0], "actions", &hasActions) == napi_ok && hasActions) {
      napi_value actionsVal = nullptr;
      bool isArr = false;
      if (napi_get_named_property(env, argv[0], "actions", &actionsVal) == napi_ok &&
          napi_is_array(env, actionsVal, &isArr) == napi_ok && isArr) {
        uint32_t count = 0;
        napi_get_array_length(env, actionsVal, &count);
        for (uint32_t i = 0; i < count; ++i) {
          napi_value el = nullptr;
          if (napi_get_element(env, actionsVal, i, &el) == napi_ok) {
            size_t len = 0;
            if (napi_get_value_string_utf8(env, el, nullptr, 0, &len) == napi_ok) {
              std::string s(len, '\0');
              if (len > 0) {
                size_t copied = 0;
                napi_get_value_string_utf8(env, el, &s[0], len + 1, &copied);
              }
              req.actions.push_back(std::move(s));
            }
          }
        }
      }
    }
  }
  const std::string chosen = showActionDialog(req);
  napi_value out = nullptr;
  napi_create_string_utf8(env, chosen.data(), chosen.size(), &out);
  return resolvedPromise(env, out);
}

} // namespace

napi_status nsRegisterWinUIDialogs(napi_env env, napi_value global) {
  napi_value dialogsObj = nullptr;
  napi_status st = napi_create_object(env, &dialogsObj);
  if (st != napi_ok) {
    return st;
  }

  const napi_property_descriptor props[] = {
      {"alert", nullptr, &napiDialogsAlert, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"confirm", nullptr, &napiDialogsConfirm, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"prompt", nullptr, &napiDialogsPrompt, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"login", nullptr, &napiDialogsLogin, nullptr, nullptr, nullptr, napi_default, nullptr},
      {"action", nullptr, &napiDialogsAction, nullptr, nullptr, nullptr, napi_default, nullptr},
  };

  st = napi_define_properties(env, dialogsObj, sizeof(props) / sizeof(props[0]), props);
  if (st != napi_ok) {
    return st;
  }
  return napi_set_named_property(env, global, "__nsDialogs", dialogsObj);
}

napi_status nsRegisterWindowsCoreServices(napi_env env, napi_value global) {
  napi_status st = nsRegisterWin32FileSystem(env, global);
  if (st != napi_ok) return st;
  st = nsRegisterWin32Connectivity(env, global);
  if (st != napi_ok) return st;
  st = nsRegisterWin32Settings(env, global);
  if (st != napi_ok) return st;
  return nsRegisterWinUIDialogs(env, global);
}
#endif

} // namespace ns::core::win32

#if defined(NS_WIN32_CORE_HAS_NAPI)
extern "C" napi_status nsRegisterWindowsCoreServices(napi_env env, napi_value global) {
  return ns::core::win32::nsRegisterWindowsCoreServices(env, global);
}
#endif
