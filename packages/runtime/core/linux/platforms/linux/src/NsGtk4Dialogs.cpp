#include "NsLinuxCoreServices.h"

#include <gtk/gtk.h>

#include <atomic>
#include <cstdlib>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

namespace ns::linux_core {

namespace {

std::atomic<GtkWindow*> gExplicitParentWindow{nullptr};

bool isTruthyEnv(const char* name) {
  const char* val = std::getenv(name);
  if (!val || val[0] == '\0') return false;
  return std::strcmp(val, "0") != 0 && std::strcmp(val, "false") != 0;
}

bool isHeadlessEnvironment() {
  if (isTruthyEnv("NS_HEADLESS") ||
      isTruthyEnv("NS_HEADLESS_DIALOGS") ||
      isTruthyEnv("NS_NO_ACTIVATE")) {
    return true;
  }
  const char* selftest = std::getenv("DYAD_SELFTEST_OUT");
  if (selftest && selftest[0] != '\0') {
    return true;
  }
  const char* display = std::getenv("DISPLAY");
  const char* wayland = std::getenv("WAYLAND_DISPLAY");
  return (!display || display[0] == '\0') && (!wayland || wayland[0] == '\0');
}

GtkWindow* resolveActiveParentWindow() {
  if (isHeadlessEnvironment() || !gtk_is_initialized()) {
    return nullptr;
  }
  if (gdk_display_get_default() == nullptr) {
    return nullptr;
  }

  GtkWindow* explicitWin = gExplicitParentWindow.load(std::memory_order_acquire);
  if (explicitWin != nullptr &&
      GTK_IS_WINDOW(explicitWin) &&
      gtk_widget_get_visible(GTK_WIDGET(explicitWin))) {
    return explicitWin;
  }

  GListModel* toplevels = gtk_window_get_toplevels();
  if (!toplevels) {
    return nullptr;
  }

  GtkWindow* firstVisible = nullptr;
  guint count = g_list_model_get_n_items(toplevels);
  for (guint i = 0; i < count; ++i) {
    GObject* item = static_cast<GObject*>(g_list_model_get_item(toplevels, i));
    if (!item) continue;
    if (GTK_IS_WINDOW(item) && gtk_widget_get_visible(GTK_WIDGET(item))) {
      GtkWindow* win = GTK_WINDOW(item);
      if (gtk_window_is_active(win)) {
        g_object_unref(item);
        return win;
      }
      if (!firstVisible) {
        firstVisible = win;
      }
    }
    g_object_unref(item);
  }
  return firstVisible;
}

#if GTK_CHECK_VERSION(4, 10, 0)
int runGtkAlertDialog(
  GtkWindow* parent,
  const std::string& title,
  const std::string& message,
  const std::vector<std::string>& buttonLabels,
  int defaultButton,
  int cancelButton
) {
  struct ChooseState {
    bool done = false;
    int chosen = -1;
  };
  auto state = std::make_shared<ChooseState>();

  std::string heading = title.empty() ? "NativeScript" : title;
  GtkAlertDialog* dialog = gtk_alert_dialog_new("%s", heading.c_str());
  if (!message.empty()) {
    gtk_alert_dialog_set_detail(dialog, message.c_str());
  }

  std::vector<const char*> cButtons;
  cButtons.reserve(buttonLabels.size() + 1);
  for (const auto& label : buttonLabels) {
    cButtons.push_back(label.c_str());
  }
  cButtons.push_back(nullptr);
  gtk_alert_dialog_set_buttons(dialog, cButtons.data());
  if (defaultButton >= 0) {
    gtk_alert_dialog_set_default_button(dialog, defaultButton);
  }
  if (cancelButton >= 0) {
    gtk_alert_dialog_set_cancel_button(dialog, cancelButton);
  }
  gtk_alert_dialog_set_modal(dialog, TRUE);

  auto onChosen = +[](GObject* source, GAsyncResult* result, gpointer userData) {
    std::unique_ptr<std::shared_ptr<ChooseState>> holder(
      static_cast<std::shared_ptr<ChooseState>*>(userData)
    );
    auto& st = *holder;
    GError* err = nullptr;
    int idx = gtk_alert_dialog_choose_finish(GTK_ALERT_DIALOG(source), result, &err);
    if (err) {
      g_error_free(err);
      st->chosen = -1;
    } else {
      st->chosen = idx;
    }
    st->done = true;
  };

  GCancellable* cancellable = g_cancellable_new();
  auto* cbState = new std::shared_ptr<ChooseState>(state);
  gtk_alert_dialog_choose(dialog, parent, cancellable, onChosen, cbState);
  while (!state->done && gtk_widget_get_visible(GTK_WIDGET(parent))) {
    g_main_context_iteration(nullptr, TRUE);
  }
  if (!state->done) {
    g_cancellable_cancel(cancellable);
    while (g_main_context_iteration(nullptr, FALSE)) {}
  }
  g_object_unref(cancellable);
  g_object_unref(dialog);
  return state->chosen;
}
#endif

} // namespace

void setGtk4DialogParentWindow(void* gtkWindowPtr) {
  gExplicitParentWindow.store(static_cast<GtkWindow*>(gtkWindowPtr), std::memory_order_release);
}

bool isGtk4DialogAvailable() {
  return resolveActiveParentWindow() != nullptr;
}

bool showGtk4AlertDialog(const Gtk4AlertOptions& opts) {
  GtkWindow* parent = resolveActiveParentWindow();
  if (!parent) {
    return false;
  }
#if GTK_CHECK_VERSION(4, 10, 0)
  std::string okLabel = opts.okButtonText.empty() ? "OK" : opts.okButtonText;
  runGtkAlertDialog(parent, opts.title.empty() ? "Alert" : opts.title, opts.message, {okLabel}, 0, 0);
  return true;
#else
  (void)opts;
  return false;
#endif
}

Gtk4ConfirmResult showGtk4ConfirmDialog(const Gtk4ConfirmOptions& opts) {
  Gtk4ConfirmResult res{};
  GtkWindow* parent = resolveActiveParentWindow();
  if (!parent) {
    res.confirmed = false;
    res.nativeShown = false;
    return res;
  }
#if GTK_CHECK_VERSION(4, 10, 0)
  std::string okLabel = opts.okButtonText.empty() ? "OK" : opts.okButtonText;
  std::string cancelLabel = opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText;
  int chosen = runGtkAlertDialog(
    parent,
    opts.title.empty() ? "Confirm" : opts.title,
    opts.message,
    {okLabel, cancelLabel},
    0,
    1
  );
  res.nativeShown = true;
  res.confirmed = (chosen == 0);
  return res;
#else
  (void)opts;
  return res;
#endif
}

Gtk4ActionResult showGtk4ActionDialog(const Gtk4ActionOptions& opts) {
  Gtk4ActionResult res{};
  std::string cancelLabel = opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText;
  res.selected = cancelLabel;

  GtkWindow* parent = resolveActiveParentWindow();
  if (!parent) {
    res.nativeShown = false;
    return res;
  }
#if GTK_CHECK_VERSION(4, 10, 0)
  std::vector<std::string> buttons = opts.actions;
  int cancelIdx = static_cast<int>(buttons.size());
  buttons.push_back(cancelLabel);

  int chosen = runGtkAlertDialog(
    parent,
    opts.title.empty() ? "Choose" : opts.title,
    opts.message,
    buttons,
    0,
    cancelIdx
  );
  res.nativeShown = true;
  if (chosen >= 0 && static_cast<size_t>(chosen) < buttons.size()) {
    res.selected = buttons[static_cast<size_t>(chosen)];
  }
  return res;
#else
  return res;
#endif
}

Gtk4PromptResult showGtk4PromptDialog(const Gtk4PromptOptions& opts) {
  Gtk4PromptResult res{};
  res.result = false;
  res.text = opts.defaultText;
  res.nativeShown = false;

  GtkWindow* parent = resolveActiveParentWindow();
  if (!parent) {
    return res;
  }

  struct PromptState {
    bool done = false;
    bool accepted = false;
    GtkWidget* entry = nullptr;
    GtkWidget* dialogWin = nullptr;
  } state{};

  GtkWidget* win = gtk_window_new();
  state.dialogWin = win;
  gtk_window_set_title(GTK_WINDOW(win), opts.title.empty() ? "Prompt" : opts.title.c_str());
  gtk_window_set_transient_for(GTK_WINDOW(win), parent);
  gtk_window_set_modal(GTK_WINDOW(win), TRUE);
  gtk_window_set_resizable(GTK_WINDOW(win), FALSE);
  gtk_window_set_default_size(GTK_WINDOW(win), 360, -1);

  GtkWidget* vbox = gtk_box_new(GTK_ORIENTATION_VERTICAL, 12);
  gtk_widget_set_margin_top(vbox, 16);
  gtk_widget_set_margin_bottom(vbox, 16);
  gtk_widget_set_margin_start(vbox, 16);
  gtk_widget_set_margin_end(vbox, 16);

  if (!opts.message.empty()) {
    GtkWidget* label = gtk_label_new(opts.message.c_str());
    gtk_label_set_wrap(GTK_LABEL(label), TRUE);
    gtk_widget_set_halign(label, GTK_ALIGN_START);
    gtk_box_append(GTK_BOX(vbox), label);
  }

  GtkWidget* entry = gtk_entry_new();
  if (!opts.defaultText.empty()) {
    gtk_editable_set_text(GTK_EDITABLE(entry), opts.defaultText.c_str());
  }
  if (opts.inputType == "password") {
    gtk_entry_set_visibility(GTK_ENTRY(entry), FALSE);
  }
  state.entry = entry;
  gtk_box_append(GTK_BOX(vbox), entry);

  GtkWidget* btnRow = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 8);
  gtk_widget_set_halign(btnRow, GTK_ALIGN_END);

  std::string cancelLabel = opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText;
  std::string okLabel = opts.okButtonText.empty() ? "OK" : opts.okButtonText;
  GtkWidget* cancelBtn = gtk_button_new_with_label(cancelLabel.c_str());
  GtkWidget* okBtn = gtk_button_new_with_label(okLabel.c_str());
  gtk_widget_add_css_class(okBtn, "suggested-action");
  gtk_box_append(GTK_BOX(btnRow), cancelBtn);
  gtk_box_append(GTK_BOX(btnRow), okBtn);
  gtk_box_append(GTK_BOX(vbox), btnRow);

  gtk_window_set_child(GTK_WINDOW(win), vbox);

  auto onAccept = +[](GtkWidget* /*w*/, gpointer ud) {
    auto* st = static_cast<PromptState*>(ud);
    st->accepted = true;
    st->done = true;
  };
  auto onCancel = +[](GtkWidget* /*w*/, gpointer ud) {
    auto* st = static_cast<PromptState*>(ud);
    st->accepted = false;
    st->done = true;
  };
  auto onCloseReq = +[](GtkWindow* /*w*/, gpointer ud) -> gboolean {
    auto* st = static_cast<PromptState*>(ud);
    st->accepted = false;
    st->done = true;
    return TRUE;
  };

  g_signal_connect(okBtn, "clicked", G_CALLBACK(onAccept), &state);
  g_signal_connect(entry, "activate", G_CALLBACK(onAccept), &state);
  g_signal_connect(cancelBtn, "clicked", G_CALLBACK(onCancel), &state);
  g_signal_connect(win, "close-request", G_CALLBACK(onCloseReq), &state);

  gtk_window_present(GTK_WINDOW(win));
  while (!state.done && gtk_widget_get_visible(GTK_WIDGET(parent))) {
    g_main_context_iteration(nullptr, TRUE);
  }

  res.nativeShown = true;
  res.result = state.accepted;
  if (state.accepted && state.entry) {
    const char* txt = gtk_editable_get_text(GTK_EDITABLE(state.entry));
    res.text = txt ? txt : "";
  } else {
    res.text = "";
  }

  g_signal_handlers_disconnect_by_data(okBtn, &state);
  g_signal_handlers_disconnect_by_data(entry, &state);
  g_signal_handlers_disconnect_by_data(cancelBtn, &state);
  g_signal_handlers_disconnect_by_data(win, &state);
  gtk_window_destroy(GTK_WINDOW(win));
  while (g_main_context_iteration(nullptr, FALSE)) {}
  return res;
}

Gtk4LoginResult showGtk4LoginDialog(const Gtk4LoginOptions& opts) {
  Gtk4LoginResult res{};
  res.result = false;
  res.userName = opts.userName;
  res.password = opts.password;
  res.nativeShown = false;

  GtkWindow* parent = resolveActiveParentWindow();
  if (!parent) {
    return res;
  }

  struct LoginState {
    bool done = false;
    bool accepted = false;
    GtkWidget* userEntry = nullptr;
    GtkWidget* passEntry = nullptr;
  } state{};

  GtkWidget* win = gtk_window_new();
  gtk_window_set_title(GTK_WINDOW(win), opts.title.empty() ? "Login" : opts.title.c_str());
  gtk_window_set_transient_for(GTK_WINDOW(win), parent);
  gtk_window_set_modal(GTK_WINDOW(win), TRUE);
  gtk_window_set_resizable(GTK_WINDOW(win), FALSE);
  gtk_window_set_default_size(GTK_WINDOW(win), 360, -1);

  GtkWidget* vbox = gtk_box_new(GTK_ORIENTATION_VERTICAL, 12);
  gtk_widget_set_margin_top(vbox, 16);
  gtk_widget_set_margin_bottom(vbox, 16);
  gtk_widget_set_margin_start(vbox, 16);
  gtk_widget_set_margin_end(vbox, 16);

  if (!opts.message.empty()) {
    GtkWidget* label = gtk_label_new(opts.message.c_str());
    gtk_label_set_wrap(GTK_LABEL(label), TRUE);
    gtk_widget_set_halign(label, GTK_ALIGN_START);
    gtk_box_append(GTK_BOX(vbox), label);
  }

  GtkWidget* userEntry = gtk_entry_new();
  if (!opts.userNameHint.empty()) {
    gtk_entry_set_placeholder_text(GTK_ENTRY(userEntry), opts.userNameHint.c_str());
  }
  if (!opts.userName.empty()) {
    gtk_editable_set_text(GTK_EDITABLE(userEntry), opts.userName.c_str());
  }
  state.userEntry = userEntry;
  gtk_box_append(GTK_BOX(vbox), userEntry);

  GtkWidget* passEntry = gtk_password_entry_new();
  gtk_password_entry_set_show_peek_icon(GTK_PASSWORD_ENTRY(passEntry), TRUE);
  if (!opts.passwordHint.empty()) {
    g_object_set(passEntry, "placeholder-text", opts.passwordHint.c_str(), nullptr);
  }
  if (!opts.password.empty()) {
    gtk_editable_set_text(GTK_EDITABLE(passEntry), opts.password.c_str());
  }
  state.passEntry = passEntry;
  gtk_box_append(GTK_BOX(vbox), passEntry);

  GtkWidget* btnRow = gtk_box_new(GTK_ORIENTATION_HORIZONTAL, 8);
  gtk_widget_set_halign(btnRow, GTK_ALIGN_END);

  std::string cancelLabel = opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText;
  std::string okLabel = opts.okButtonText.empty() ? "OK" : opts.okButtonText;
  GtkWidget* cancelBtn = gtk_button_new_with_label(cancelLabel.c_str());
  GtkWidget* okBtn = gtk_button_new_with_label(okLabel.c_str());
  gtk_widget_add_css_class(okBtn, "suggested-action");
  gtk_box_append(GTK_BOX(btnRow), cancelBtn);
  gtk_box_append(GTK_BOX(btnRow), okBtn);
  gtk_box_append(GTK_BOX(vbox), btnRow);

  gtk_window_set_child(GTK_WINDOW(win), vbox);

  auto onAccept = +[](GtkWidget* /*w*/, gpointer ud) {
    auto* st = static_cast<LoginState*>(ud);
    st->accepted = true;
    st->done = true;
  };
  auto onCancel = +[](GtkWidget* /*w*/, gpointer ud) {
    auto* st = static_cast<LoginState*>(ud);
    st->accepted = false;
    st->done = true;
  };
  auto onCloseReq = +[](GtkWindow* /*w*/, gpointer ud) -> gboolean {
    auto* st = static_cast<LoginState*>(ud);
    st->accepted = false;
    st->done = true;
    return TRUE;
  };

  g_signal_connect(okBtn, "clicked", G_CALLBACK(onAccept), &state);
  g_signal_connect(passEntry, "activate", G_CALLBACK(onAccept), &state);
  g_signal_connect(cancelBtn, "clicked", G_CALLBACK(onCancel), &state);
  g_signal_connect(win, "close-request", G_CALLBACK(onCloseReq), &state);

  gtk_window_present(GTK_WINDOW(win));
  while (!state.done && gtk_widget_get_visible(GTK_WIDGET(parent))) {
    g_main_context_iteration(nullptr, TRUE);
  }

  res.nativeShown = true;
  res.result = state.accepted;
  if (state.accepted) {
    const char* u = state.userEntry ? gtk_editable_get_text(GTK_EDITABLE(state.userEntry)) : "";
    const char* p = state.passEntry ? gtk_editable_get_text(GTK_EDITABLE(state.passEntry)) : "";
    res.userName = u ? u : "";
    res.password = p ? p : "";
  }

  g_signal_handlers_disconnect_by_data(okBtn, &state);
  g_signal_handlers_disconnect_by_data(passEntry, &state);
  g_signal_handlers_disconnect_by_data(cancelBtn, &state);
  g_signal_handlers_disconnect_by_data(win, &state);
  gtk_window_destroy(GTK_WINDOW(win));
  while (g_main_context_iteration(nullptr, FALSE)) {}
  return res;
}

#if NS_LINUX_CORE_HAS_NAPI
namespace detail {

namespace {

bool readOptString(napi_env env, napi_value obj, const char* prop, std::string& out) {
  napi_value v = nullptr;
  if (napi_get_named_property(env, obj, prop, &v) != napi_ok || !v) return false;
  napi_valuetype t = napi_undefined;
  if (napi_typeof(env, v, &t) != napi_ok || t != napi_string) return false;
  size_t len = 0;
  if (napi_get_value_string_utf8(env, v, nullptr, 0, &len) != napi_ok) return false;
  out.resize(len);
  size_t copied = 0;
  if (napi_get_value_string_utf8(env, v, out.data(), len + 1, &copied) != napi_ok) return false;
  out.resize(copied);
  return true;
}

napi_value resolvePromise(napi_env env, napi_value resultVal) {
  napi_deferred deferred = nullptr;
  napi_value promise = nullptr;
  if (napi_create_promise(env, &deferred, &promise) != napi_ok) {
    return nullptr;
  }
  napi_resolve_deferred(env, deferred, resultVal);
  return promise;
}

napi_value NapiAlert(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Gtk4AlertOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      readOptString(env, argv[0], "title", opts.title);
      readOptString(env, argv[0], "message", opts.message);
      readOptString(env, argv[0], "okButtonText", opts.okButtonText);
    }
  }
  showGtk4AlertDialog(opts);
  napi_value undef = nullptr;
  napi_get_undefined(env, &undef);
  return resolvePromise(env, undef);
}

napi_value NapiConfirm(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Gtk4ConfirmOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      readOptString(env, argv[0], "title", opts.title);
      readOptString(env, argv[0], "message", opts.message);
      readOptString(env, argv[0], "okButtonText", opts.okButtonText);
      readOptString(env, argv[0], "cancelButtonText", opts.cancelButtonText);
    }
  }
  Gtk4ConfirmResult r = showGtk4ConfirmDialog(opts);
  napi_value b = nullptr;
  napi_get_boolean(env, r.confirmed, &b);
  return resolvePromise(env, b);
}

napi_value NapiPrompt(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Gtk4PromptOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      readOptString(env, argv[0], "title", opts.title);
      readOptString(env, argv[0], "message", opts.message);
      readOptString(env, argv[0], "defaultText", opts.defaultText);
      readOptString(env, argv[0], "okButtonText", opts.okButtonText);
      readOptString(env, argv[0], "cancelButtonText", opts.cancelButtonText);
      readOptString(env, argv[0], "inputType", opts.inputType);
    }
  }
  Gtk4PromptResult r = showGtk4PromptDialog(opts);
  napi_value out = nullptr;
  napi_create_object(env, &out);
  napi_value resBool = nullptr;
  napi_value txtVal = nullptr;
  napi_get_boolean(env, r.result, &resBool);
  napi_create_string_utf8(env, r.text.data(), r.text.size(), &txtVal);
  napi_set_named_property(env, out, "result", resBool);
  napi_set_named_property(env, out, "text", txtVal);
  return resolvePromise(env, out);
}

napi_value NapiLogin(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Gtk4LoginOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      readOptString(env, argv[0], "title", opts.title);
      readOptString(env, argv[0], "message", opts.message);
      readOptString(env, argv[0], "userNameHint", opts.userNameHint);
      readOptString(env, argv[0], "passwordHint", opts.passwordHint);
      if (!readOptString(env, argv[0], "userName", opts.userName)) {
        readOptString(env, argv[0], "username", opts.userName);
      }
      readOptString(env, argv[0], "password", opts.password);
      readOptString(env, argv[0], "okButtonText", opts.okButtonText);
      readOptString(env, argv[0], "cancelButtonText", opts.cancelButtonText);
    }
  }
  Gtk4LoginResult r = showGtk4LoginDialog(opts);
  napi_value out = nullptr;
  napi_create_object(env, &out);
  napi_value resBool = nullptr;
  napi_value uVal = nullptr;
  napi_value pVal = nullptr;
  napi_get_boolean(env, r.result, &resBool);
  napi_create_string_utf8(env, r.userName.data(), r.userName.size(), &uVal);
  napi_create_string_utf8(env, r.password.data(), r.password.size(), &pVal);
  napi_set_named_property(env, out, "result", resBool);
  napi_set_named_property(env, out, "userName", uVal);
  napi_set_named_property(env, out, "password", pVal);
  return resolvePromise(env, out);
}

napi_value NapiAction(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, nullptr, nullptr);
  Gtk4ActionOptions opts{};
  if (argc >= 1) {
    napi_valuetype t = napi_undefined;
    if (napi_typeof(env, argv[0], &t) == napi_ok && t == napi_object) {
      readOptString(env, argv[0], "title", opts.title);
      readOptString(env, argv[0], "message", opts.message);
      readOptString(env, argv[0], "cancelButtonText", opts.cancelButtonText);
      napi_value arr = nullptr;
      bool isArr = false;
      if (napi_get_named_property(env, argv[0], "actions", &arr) == napi_ok &&
          napi_is_array(env, arr, &isArr) == napi_ok && isArr) {
        uint32_t len = 0;
        napi_get_array_length(env, arr, &len);
        opts.actions.reserve(len);
        for (uint32_t i = 0; i < len; ++i) {
          napi_value el = nullptr;
          if (napi_get_element(env, arr, i, &el) != napi_ok) continue;
          napi_valuetype et = napi_undefined;
          if (napi_typeof(env, el, &et) != napi_ok || et != napi_string) continue;
          size_t slen = 0;
          napi_get_value_string_utf8(env, el, nullptr, 0, &slen);
          std::string s(slen, '\0');
          size_t copied = 0;
          napi_get_value_string_utf8(env, el, s.data(), slen + 1, &copied);
          s.resize(copied);
          opts.actions.push_back(std::move(s));
        }
      }
    }
  }
  Gtk4ActionResult r = showGtk4ActionDialog(opts);
  napi_value out = nullptr;
  napi_create_string_utf8(env, r.selected.data(), r.selected.size(), &out);
  return resolvePromise(env, out);
}

} // namespace

bool registerGtk4DialogsNapi(napi_env env, napi_value global) {
  if (!env || !global) return false;
  napi_value obj = nullptr;
  if (napi_create_object(env, &obj) != napi_ok) return false;

  const napi_property_descriptor props[] = {
    {"alert", nullptr, NapiAlert, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"confirm", nullptr, NapiConfirm, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"prompt", nullptr, NapiPrompt, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"login", nullptr, NapiLogin, nullptr, nullptr, nullptr, napi_default, nullptr},
    {"action", nullptr, NapiAction, nullptr, nullptr, nullptr, napi_default, nullptr},
  };
  if (napi_define_properties(env, obj, sizeof(props) / sizeof(props[0]), props) != napi_ok) {
    return false;
  }
  return napi_set_named_property(env, global, "__nsDialogs", obj) == napi_ok;
}

} // namespace detail
#endif // NS_LINUX_CORE_HAS_NAPI

} // namespace ns::linux_core

#if NS_LINUX_CORE_HAS_NAPI
extern "C" NS_LINUX_CORE_API bool nsRegisterLinuxCoreServices(napi_env env, napi_value global) {
  if (!env || !global) return false;
  const bool fsOk = ns::linux_core::detail::registerLinuxFileSystemNapi(env, global);
  const bool connOk = ns::linux_core::detail::registerLinuxConnectivityNapi(env, global);
  const bool settingsOk = ns::linux_core::detail::registerLinuxSettingsNapi(env, global);
  const bool dialogsOk = ns::linux_core::detail::registerGtk4DialogsNapi(env, global);
  return fsOk && connOk && settingsOk && dialogsOk;
}
#endif
