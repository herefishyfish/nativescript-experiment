#include "NsWinUIBackendInternal.h"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <filesystem>

namespace ns::desktop {

NsWinUIPlatformBackend::NsWinUIPlatformBackend(NsDesktopEngine* engine) : engine_(engine) {}

NsWinUIPlatformBackend::~NsWinUIPlatformBackend() {
  destroyWindow();
}

// --------------------------------------------------------------------------
// Window Lifecycle
// --------------------------------------------------------------------------

bool NsWinUIPlatformBackend::createWindow(const NsWindowCreateOptions& opts, std::string& errOut) {
  if (!ensureWinUI3RuntimeInitialized(errOut)) {
    return false;
  }

  auto& rt = winuiRuntimeSingleton();
  if (!rt.classRegistered) {
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.style = CS_HREDRAW | CS_VREDRAW;
    wc.lpfnWndProc = &NsWinUIPlatformBackend::hostWndProc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = kHostWindowClass;
    RegisterClassExW(&wc);
    rt.classRegistered = true;
  }

  minWidth_ = std::max(240, opts.minWidth);
  minHeight_ = std::max(180, opts.minHeight);
  darkMode_ = opts.darkMode;
  hidden_ = opts.hidden;
  windowBgColor_ = opts.backgroundColor;

  // Query system DPI
  UINT sysDpi = GetDpiForSystem();
  dpiScale_ = sysDpi > 0 ? static_cast<float>(sysDpi) / 96.0f : 1.0f;

  clientWidthDip_ = static_cast<float>(std::max(160, opts.width));
  clientHeightDip_ = static_cast<float>(std::max(120, opts.height));

  DWORD style = WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN;
  DWORD exStyle = hidden_ ? (WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) : WS_EX_APPWINDOW;

  RECT wr{
    0,
    0,
    static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
    static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
  };
  AdjustWindowRectExForDpi(&wr, style, FALSE, exStyle, sysDpi > 0 ? sysDpi : 96u);

  int posX = hidden_ ? -32000 : CW_USEDEFAULT;
  int posY = hidden_ ? -32000 : CW_USEDEFAULT;

  std::wstring wTitle = winuiUtf8ToWide(opts.title);
  hwnd_ = CreateWindowExW(
    exStyle,
    kHostWindowClass,
    wTitle.c_str(),
    style,
    posX,
    posY,
    wr.right - wr.left,
    wr.bottom - wr.top,
    nullptr,
    nullptr,
    GetModuleHandleW(nullptr),
    this
  );
  if (!hwnd_) {
    errOut = "CreateWindowExW failed for WinUI 3 host window (err=" + std::to_string(GetLastError()) + ")";
    return false;
  }

  UINT winDpi = GetDpiForWindow(hwnd_);
  if (winDpi > 0) {
    dpiScale_ = static_cast<float>(winDpi) / 96.0f;
  }

  applyWindowTitlebarTheme();

  if (hidden_) {
    BOOL cloak = TRUE;
    DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
  }

  try {
    xamlSource_ = muxh::DesktopWindowXamlSource();
    auto windowId = winrt::Microsoft::UI::GetWindowIdFromWindow(hwnd_);
    xamlSource_.Initialize(windowId);

    RECT clientRc{};
    GetClientRect(hwnd_, &clientRc);
    int cw = std::max(1, static_cast<int>(clientRc.right - clientRc.left));
    int ch = std::max(1, static_cast<int>(clientRc.bottom - clientRc.top));
    clientWidthDip_ = static_cast<float>(cw) / dpiScale_;
    clientHeightDip_ = static_cast<float>(ch) / dpiScale_;
    xamlSource_.SiteBridge().MoveAndResize({ 0, 0, cw, ch });

    rootHostCanvas_ = muxc::Canvas();
    rootHostCanvas_.Width(clientWidthDip_);
    rootHostCanvas_.Height(clientHeightDip_);
    rootHostCanvas_.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    rootHostCanvas_.Background(makeSolidBrush(effectiveWindowBgColor()));
    xamlSource_.Content(rootHostCanvas_);
  } catch (winrt::hresult_error const& e) {
    errOut = "WinUI 3 DesktopWindowXamlSource initialization failed: " + winuiHstringToUtf8(e.message());
    DestroyWindow(hwnd_);
    hwnd_ = nullptr;
    return false;
  }

  // Show window (cloaked & off-screen if hidden so DirectComposition still renders screenshots!)
  ShowWindow(hwnd_, hidden_ ? SW_SHOWNOACTIVATE : SW_SHOW);
  UpdateWindow(hwnd_);
  open_ = true;
  if (std::find(rt.activeBackends.begin(), rt.activeBackends.end(), this) == rt.activeBackends.end()) {
    rt.activeBackends.push_back(this);
  }

  // Pump initial XAML island startup messages
  pumpEvents();
  return true;
}

void NsWinUIPlatformBackend::destroyWindow() {
  {
    auto& rt = winuiRuntimeSingleton();
    auto& list = rt.activeBackends;
    list.erase(std::remove(list.begin(), list.end(), this), list.end());
  }
  open_ = false;
  if (alive_) alive_->store(false, std::memory_order_release);
  setAnimationTickActive(false);
  releaseCaptureSurface();

  try {
    if (animTimer_) {
      animTimer_.Stop();
      if (animTimerToken_.value) {
        animTimer_.Tick(animTimerToken_);
        animTimerToken_ = {};
      }
      animTimer_ = nullptr;
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("destroyWindow.animTimer", e);
    animTimer_ = nullptr;
  } catch (const std::exception& e) {
    logWinUIStdException("destroyWindow.animTimer", e);
    animTimer_ = nullptr;
  }

  // Hide host window first so TSF / InputFocus detaches cleanly from TextBox/ListView
  if (hwnd_ && IsWindow(hwnd_)) {
    ShowWindow(hwnd_, SW_HIDE);
  }

  // Tear down all native views cleanly before closing DesktopWindowXamlSource
  std::vector<uint32_t> ids;
  ids.reserve(views_.size());
  for (const auto& kv : views_) ids.push_back(kv.first);
  for (uint32_t id : ids) {
    destroyNativeView(id);
  }
  views_.clear();

  try {
    if (xamlSource_) {
      xamlSource_.Content(nullptr);
    }
    if (rootHostCanvas_) {
      rootHostCanvas_.Children().Clear();
      rootHostCanvas_ = nullptr;
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("destroyWindow.rootHostCanvas", e);
    rootHostCanvas_ = nullptr;
  } catch (const std::exception& e) {
    logWinUIStdException("destroyWindow.rootHostCanvas", e);
    rootHostCanvas_ = nullptr;
  }

  // Pump messages so WinUI 3 finishes unloading TextBox / ContentIsland before Close()
  {
    MSG msg{};
    int guard = 0;
    while (guard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
  }

  try {
    if (xamlSource_) {
      xamlSource_.Close();
      xamlSource_ = nullptr;
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("destroyWindow.xamlSource", e);
    xamlSource_ = nullptr;
  } catch (const std::exception& e) {
    logWinUIStdException("destroyWindow.xamlSource", e);
    xamlSource_ = nullptr;
  }

  {
    MSG msg{};
    int guard = 0;
    while (guard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
  }

  if (hwnd_ && IsWindow(hwnd_)) {
    HWND h = hwnd_;
    hwnd_ = nullptr;
    SetWindowLongPtrW(h, GWLP_USERDATA, 0);
    DestroyWindow(h);
  }
  hwnd_ = nullptr;

  // Drain any queued WM_DESTROY / XAML / CoreMessaging teardown messages before process exit
  for (int pass = 0; pass < 3; ++pass) {
    MSG msg{};
    int drainGuard = 0;
    while (drainGuard++ < 64 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
      TranslateMessage(&msg);
      DispatchMessageW(&msg);
    }
    if (pass < 2) Sleep(10);
  }
}

bool NsWinUIPlatformBackend::isOpen() const {
  return open_ && hwnd_ != nullptr && IsWindow(hwnd_);
}

void NsWinUIPlatformBackend::setTitle(const std::string& title) {
  if (hwnd_ && IsWindow(hwnd_)) {
    std::wstring w = winuiUtf8ToWide(title);
    SetWindowTextW(hwnd_, w.c_str());
  }
}

void NsWinUIPlatformBackend::setDarkMode(bool dark) {
  darkMode_ = dark;
  applyWindowTitlebarTheme();
  try {
    if (rootHostCanvas_) {
      rootHostCanvas_.RequestedTheme(dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      if ((windowBgColor_ & 0xffu) == 0u) {
        rootHostCanvas_.Background(makeSolidBrush(effectiveWindowBgColor()));
      }
    }
    for (auto& kv : views_) {
      auto& rec = *kv.second;
      if (rec.attachElement) {
        rec.attachElement.RequestedTheme(dark ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
      }
      if (rec.kind == NodeKind::Text && !rec.hasTextColor) {
        if (auto tb = rec.primaryElement.try_as<muxc::TextBlock>()) {
          tb.Foreground(makeSolidBrush(defaultTextColor()));
        }
      }
      if (rec.kind == NodeKind::Input) {
        applyDefaultInputChrome(rec);
      }
      if (rec.isDynamicPlugin && rec.plugin) {
        rec.plugin->onDarkModeChanged(rec.nodeId, rec.pluginHandle, dark);
      }
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("setDarkMode", e);
  } catch (const std::exception& e) {
    logWinUIStdException("setDarkMode", e);
  }
}

void NsWinUIPlatformBackend::resize(int width, int height) {
  int w = std::max(minWidth_, width);
  int h = std::max(minHeight_, height);
  clientWidthDip_ = static_cast<float>(w);
  clientHeightDip_ = static_cast<float>(h);
  if (hwnd_ && IsWindow(hwnd_)) {
    DWORD style = static_cast<DWORD>(GetWindowLongPtrW(hwnd_, GWL_STYLE));
    DWORD exStyle = static_cast<DWORD>(GetWindowLongPtrW(hwnd_, GWL_EXSTYLE));
    UINT dpi = GetDpiForWindow(hwnd_);
    RECT wr{
      0,
      0,
      static_cast<LONG>(std::round(clientWidthDip_ * dpiScale_)),
      static_cast<LONG>(std::round(clientHeightDip_ * dpiScale_))
    };
    AdjustWindowRectExForDpi(&wr, style, FALSE, exStyle, dpi > 0 ? dpi : 96u);
    SetWindowPos(
      hwnd_, nullptr, 0, 0,
      wr.right - wr.left, wr.bottom - wr.top,
      SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE
    );
    syncSiteBridgeSize();
  }
}

bool NsWinUIPlatformBackend::pumpEvents() {
  if (!open_) return false;
  MSG msg{};
  int guard = 0;
  while (guard++ < 256 && PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
    if (msg.message == WM_QUIT) {
      open_ = false;
      break;
    }
    TranslateMessage(&msg);
    DispatchMessageW(&msg);
  }
  if (animTickActive_ && engine_) {
    engine_->tickAnimations();
  }
  return isOpen();
}

void NsWinUIPlatformBackend::releaseCaptureSurface() {
  if (captureMemDc_) {
    if (captureOldBmp_) {
      SelectObject(captureMemDc_, captureOldBmp_);
      captureOldBmp_ = nullptr;
    }
    DeleteDC(captureMemDc_);
    captureMemDc_ = nullptr;
  }
  if (captureDib_) {
    DeleteObject(captureDib_);
    captureDib_ = nullptr;
  }
  captureBits_ = nullptr;
  captureW_ = 0;
  captureH_ = 0;
}

bool NsWinUIPlatformBackend::captureClientFrameToBuffer(
  int& outW,
  int& outH,
  bool allowWaitFlush,
  std::string& errOut
) {
  RECT rc{};
  GetClientRect(hwnd_, &rc);
  const int w = std::max(1, static_cast<int>(rc.right - rc.left));
  const int h = std::max(1, static_cast<int>(rc.bottom - rc.top));

  if (!captureMemDc_ || !captureDib_ || !captureBits_ || captureW_ != w || captureH_ != h) {
    releaseCaptureSurface();
    HDC wdc = GetDC(hwnd_);
    captureMemDc_ = CreateCompatibleDC(wdc);
    BITMAPINFO bmi{};
    bmi.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    bmi.bmiHeader.biWidth = w;
    bmi.bmiHeader.biHeight = -h; // top-down
    bmi.bmiHeader.biPlanes = 1;
    bmi.bmiHeader.biBitCount = 32;
    bmi.bmiHeader.biCompression = BI_RGB;

    captureDib_ = CreateDIBSection(
      captureMemDc_, &bmi, DIB_RGB_COLORS, reinterpret_cast<void**>(&captureBits_), nullptr, 0
    );
    ReleaseDC(hwnd_, wdc);
    if (!captureMemDc_ || !captureDib_ || !captureBits_) {
      releaseCaptureSurface();
      errOut = "CreateDIBSection failed during WinUI 3 screenshot capture";
      return false;
    }
    captureOldBmp_ = SelectObject(captureMemDc_, captureDib_);
    captureW_ = w;
    captureH_ = h;
  }

  NsColorRgba bg(effectiveWindowBgColor());
  const uint32_t bgBgra = (0xffu << 24) | (static_cast<uint32_t>(bg.r()) << 16) |
                          (static_cast<uint32_t>(bg.g()) << 8) | static_cast<uint32_t>(bg.b());
  auto* px = reinterpret_cast<uint32_t*>(captureBits_);
  const size_t totalPx = static_cast<size_t>(w) * static_cast<size_t>(h);

  const int maxAttempts = allowWaitFlush ? 3 : 1;
  for (int attempt = 0; attempt < maxAttempts; ++attempt) {
    std::fill(px, px + totalPx, bgBgra);
    PrintWindow(hwnd_, captureMemDc_, PW_RENDERFULLCONTENT | PW_CLIENTONLY);

    if (!allowWaitFlush || attempt + 1 >= maxAttempts) {
      break;
    }

    const uint32_t firstRgb = px[0] & 0x00ffffffu;
    bool hasContent = false;
    const size_t step = std::max<size_t>(1, totalPx / 1024);
    for (size_t i = 0; i < totalPx; i += step) {
      if ((px[i] & 0x00ffffffu) != firstRgb) {
        hasContent = true;
        break;
      }
    }
    if (hasContent) break;
    DwmFlush();
    pumpEvents();
  }

  for (size_t i = 0; i < totalPx; ++i) {
    px[i] |= 0xff000000u;
  }
  outW = w;
  outH = h;
  return true;
}

bool NsWinUIPlatformBackend::captureScreenshot(const std::string& pngPath, std::string& errOut) {
  if (!hwnd_ || !IsWindow(hwnd_)) {
    errOut = "Cannot capture screenshot: WinUI 3 host window is closed";
    return false;
  }

  auto& rt = winuiRuntimeSingleton();
  if (!rt.wicFactory) {
    errOut = "WIC factory unavailable";
    return false;
  }

  try {
    if (rootHostCanvas_) {
      rootHostCanvas_.UpdateLayout();
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("captureScreenshot.UpdateLayout", e);
  } catch (const std::exception& e) {
    logWinUIStdException("captureScreenshot.UpdateLayout", e);
  }
  pumpEvents();

  bool temporarilyUncloaked = false;
  if (hidden_) {
    // Uncloak offscreen (-32000, -32000) with WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE (zero focus steal)
    BOOL cloak = FALSE;
    DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
    temporarilyUncloaked = true;
  }

  int w = 0, h = 0;
  bool ok = captureClientFrameToBuffer(w, h, true, errOut);
  if (ok) {
    ok = saveBgraToPngFile(
      rt.wicFactory.Get(), pngPath, captureBits_,
      static_cast<uint32_t>(w), static_cast<uint32_t>(h), errOut
    );
  }

  if (temporarilyUncloaked) {
    BOOL cloak = TRUE;
    DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
  }

  return ok;
}

bool NsWinUIPlatformBackend::captureBurstFrames(
  uint32_t count,
  uint32_t intervalMs,
  const std::string& outDir,
  std::vector<std::string>& outPaths,
  std::string& errOut
) {
  outPaths.clear();
  if (!hwnd_ || !IsWindow(hwnd_)) {
    errOut = "Cannot capture burst frames: WinUI 3 host window is closed";
    return false;
  }
  auto& rt = winuiRuntimeSingleton();
  if (!rt.wicFactory) {
    errOut = "WIC factory unavailable";
    return false;
  }
  if (count == 0) return true;

  std::error_code ec;
  std::filesystem::path dirPath(winuiUtf8ToWide(outDir));
  std::filesystem::create_directories(dirPath, ec);
  if (ec) {
    errOut = "Failed to create burst output directory: " + outDir;
    return false;
  }

  try {
    if (rootHostCanvas_) {
      rootHostCanvas_.UpdateLayout();
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("captureBurstFrames.UpdateLayout", e);
  } catch (const std::exception& e) {
    logWinUIStdException("captureBurstFrames.UpdateLayout", e);
  }
  pumpEvents();

  bool temporarilyUncloaked = false;
  if (hidden_) {
    BOOL cloak = FALSE;
    DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
    temporarilyUncloaked = true;
  }

  outPaths.reserve(count);
  bool ok = true;
  for (uint32_t i = 0; i < count; ++i) {
    const auto frameStart = std::chrono::steady_clock::now();
    pumpEvents();
    int w = 0, h = 0;
    if (!captureClientFrameToBuffer(w, h, i == 0, errOut)) {
      ok = false;
      break;
    }
    char fname[64];
    std::snprintf(fname, sizeof(fname), "frame_%03u.png", i);
    std::filesystem::path framePath = dirPath / fname;
    std::string utf8FramePath = winuiWideToUtf8(framePath.wstring());
    if (!saveBgraToPngFile(
          rt.wicFactory.Get(), utf8FramePath, captureBits_,
          static_cast<uint32_t>(w), static_cast<uint32_t>(h), errOut)) {
      ok = false;
      break;
    }
    outPaths.push_back(std::move(utf8FramePath));

    if (i + 1 < count && intervalMs > 0) {
      const auto elapsedMs = std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now() - frameStart
      ).count();
      if (elapsedMs < static_cast<long long>(intervalMs)) {
        Sleep(static_cast<DWORD>(intervalMs - static_cast<uint32_t>(elapsedMs)));
      }
    }
  }

  if (temporarilyUncloaked) {
    BOOL cloak = TRUE;
    DwmSetWindowAttribute(hwnd_, DWMWA_CLOAK, &cloak, sizeof(cloak));
  }
  return ok;
}

void NsWinUIPlatformBackend::setAnimationTickActive(bool active) {
  if (animTickActive_ == active) return;
  animTickActive_ = active;

  try {
    if (active) {
      // Real WinUI 3 CompositionTarget::Rendering (vsync) + DispatcherQueueTimer (for hidden/offscreen)
      if (!renderingToken_.value) {
        renderingToken_ = muxm::CompositionTarget::Rendering(
          [this](winrt::Windows::Foundation::IInspectable const&, winrt::Windows::Foundation::IInspectable const&) {
            if (animTickActive_ && engine_) {
              engine_->tickAnimations();
            }
          }
        );
      }
      auto& rt = winuiRuntimeSingleton();
      if (!animTimer_ && rt.dqController) {
        animTimer_ = rt.dqController.DispatcherQueue().CreateTimer();
        animTimer_.Interval(std::chrono::milliseconds(8));
        animTimer_.IsRepeating(true);
        animTimerToken_ = animTimer_.Tick(
          [this](mud::DispatcherQueueTimer const&, winrt::Windows::Foundation::IInspectable const&) {
            if (animTickActive_ && engine_) {
              engine_->tickAnimations();
            }
          }
        );
      }
      if (animTimer_) animTimer_.Start();
    } else {
      if (renderingToken_.value) {
        muxm::CompositionTarget::Rendering(renderingToken_);
        renderingToken_ = {};
      }
      if (animTimer_) {
        animTimer_.Stop();
      }
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("setAnimationTickActive", e);
  } catch (const std::exception& e) {
    logWinUIStdException("setAnimationTickActive", e);
  }
}

NsDialogResult NsWinUIPlatformBackend::showDialog(const NsDialogOptions& opts) {
  if (hidden_ || !rootHostCanvas_ || !rootHostCanvas_.XamlRoot()) {
    return NsDialogResult{ true, false, "winui3-contentdialog" };
  }

  bool confirmed = true;
  bool shown = false;
  try {
    muxc::ContentDialog dlg;
    dlg.XamlRoot(rootHostCanvas_.XamlRoot());
    dlg.RequestedTheme(darkMode_ ? mux::ElementTheme::Dark : mux::ElementTheme::Light);
    dlg.Title(winrt::box_value(winuiUtf8ToHstring(opts.title.empty() ? "NativeScript" : opts.title)));
    dlg.Content(winrt::box_value(winuiUtf8ToHstring(opts.message)));
    dlg.PrimaryButtonText(winuiUtf8ToHstring(opts.okButtonText.empty() ? "OK" : opts.okButtonText));
    if (opts.kind == "confirm") {
      dlg.CloseButtonText(winuiUtf8ToHstring(opts.cancelButtonText.empty() ? "Cancel" : opts.cancelButtonText));
    }
    dlg.DefaultButton(muxc::ContentDialogButton::Primary);

    auto op = dlg.ShowAsync();
    shown = true;
    while (op.Status() == winrt::Windows::Foundation::AsyncStatus::Started && isOpen()) {
      MSG msg{};
      if (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
      } else {
        Sleep(8);
      }
    }
    if (op.Status() == winrt::Windows::Foundation::AsyncStatus::Completed) {
      confirmed = (op.GetResults() == muxc::ContentDialogResult::Primary);
    }
  } catch (const winrt::hresult_error& e) {
    logWinUIException("showDialog", e);
    return NsDialogResult{ true, false, "winui3-contentdialog" };
  } catch (const std::exception& e) {
    logWinUIStdException("showDialog", e);
    return NsDialogResult{ true, false, "winui3-contentdialog" };
  }

  return NsDialogResult{ confirmed, shown, "winui3-contentdialog" };
}

bool NsWinUIPlatformBackend::applyNodeA11y(uint32_t nodeId, const NsNodeA11y& a11y) {
  auto* rec = findRecord(nodeId);
  if (!rec || !rec->primaryElement) return false;

  try {
    mux::DependencyObject target = rec->primaryElement;
    if (!a11y.label.empty()) {
      muxa::AutomationProperties::SetName(target, winuiUtf8ToHstring(a11y.label));
    }
    if (!a11y.hint.empty()) {
      muxa::AutomationProperties::SetHelpText(target, winuiUtf8ToHstring(a11y.hint));
    }
    if (!a11y.value.empty()) {
      muxa::AutomationProperties::SetFullDescription(target, winuiUtf8ToHstring(a11y.value));
    }
    if (!a11y.identifier.empty()) {
      muxa::AutomationProperties::SetAutomationId(target, winuiUtf8ToHstring(a11y.identifier));
    }

    muxap::AutomationLiveSetting live = muxap::AutomationLiveSetting::Off;
    if (a11y.liveRegion == A11Y_LIVE_POLITE) live = muxap::AutomationLiveSetting::Polite;
    else if (a11y.liveRegion == A11Y_LIVE_ASSERTIVE) live = muxap::AutomationLiveSetting::Assertive;
    muxa::AutomationProperties::SetLiveSetting(target, live);

    muxap::AutomationHeadingLevel heading = a11y.heading
      ? muxap::AutomationHeadingLevel::Level1
      : muxap::AutomationHeadingLevel::None;
    muxa::AutomationProperties::SetHeadingLevel(target, heading);

    muxap::AccessibilityView view = (a11y.hidden || !a11y.enabled)
      ? muxap::AccessibilityView::Raw
      : muxap::AccessibilityView::Control;
    muxa::AutomationProperties::SetAccessibilityView(target, view);

    rec->a11yApplied = true;
    return true;
  } catch (const winrt::hresult_error& e) {
    logWinUIException("applyNodeA11y", e);
    return false;
  } catch (const std::exception& e) {
    logWinUIStdException("applyNodeA11y", e);
    return false;
  }
}

bool NsWinUIPlatformBackend::hasNativeA11yApplied(uint32_t nodeId) const {
  auto it = views_.find(nodeId);
  return it != views_.end() && it->second->a11yApplied;
}

void NsWinUIPlatformBackend::applyWindowTitlebarTheme() {
  if (!hwnd_ || !IsWindow(hwnd_)) return;
  BOOL dark = darkMode_ ? TRUE : FALSE;
  DwmSetWindowAttribute(hwnd_, DWMWA_USE_IMMERSIVE_DARK_MODE, &dark, sizeof(dark));
}

void NsWinUIPlatformBackend::syncSiteBridgeSize() {
  if (!hwnd_ || !xamlSource_) return;
  RECT rc{};
  if (GetClientRect(hwnd_, &rc) && rc.right > rc.left && rc.bottom > rc.top) {
    int pw = rc.right - rc.left;
    int ph = rc.bottom - rc.top;
    clientWidthDip_ = static_cast<float>(pw) / dpiScale_;
    clientHeightDip_ = static_cast<float>(ph) / dpiScale_;
    try {
      xamlSource_.SiteBridge().MoveAndResize({ 0, 0, pw, ph });
      if (rootHostCanvas_) {
        rootHostCanvas_.Width(clientWidthDip_);
        rootHostCanvas_.Height(clientHeightDip_);
      }
    } catch (const winrt::hresult_error& e) {
      logWinUIException("syncSiteBridgeSize", e);
    } catch (const std::exception& e) {
      logWinUIStdException("syncSiteBridgeSize", e);
    }
  }
}

LRESULT CALLBACK NsWinUIPlatformBackend::hostWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  NsWinUIPlatformBackend* self = nullptr;
  if (msg == WM_NCCREATE) {
    auto* cs = reinterpret_cast<CREATESTRUCTW*>(lParam);
    self = reinterpret_cast<NsWinUIPlatformBackend*>(cs->lpCreateParams);
    SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(self));
    self->hwnd_ = hwnd;
  } else {
    self = reinterpret_cast<NsWinUIPlatformBackend*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
  }
  if (self) return self->handleHostMessage(msg, wParam, lParam);
  return DefWindowProcW(hwnd, msg, wParam, lParam);
}

LRESULT NsWinUIPlatformBackend::handleHostMessage(UINT msg, WPARAM wParam, LPARAM lParam) {
  switch (msg) {
    case WM_GETMINMAXINFO: {
      auto* mmi = reinterpret_cast<MINMAXINFO*>(lParam);
      mmi->ptMinTrackSize.x = static_cast<LONG>(std::round(minWidth_ * dpiScale_));
      mmi->ptMinTrackSize.y = static_cast<LONG>(std::round(minHeight_ * dpiScale_));
      return 0;
    }

    case WM_SIZE: {
      UINT pw = LOWORD(lParam);
      UINT ph = HIWORD(lParam);
      if (pw > 0 && ph > 0) {
        syncSiteBridgeSize();
        if (engine_) {
          engine_->onResize(clientWidthDip_, clientHeightDip_);
          engine_->ensureLayoutUpToDate();
        }
      }
      return 0;
    }

    case WM_DPICHANGED: {
      UINT newDpi = HIWORD(wParam);
      if (newDpi > 0) {
        dpiScale_ = static_cast<float>(newDpi) / 96.0f;
      }
      auto* suggested = reinterpret_cast<const RECT*>(lParam);
      if (suggested) {
        SetWindowPos(
          hwnd_, nullptr, suggested->left, suggested->top,
          suggested->right - suggested->left, suggested->bottom - suggested->top,
          SWP_NOZORDER | SWP_NOACTIVATE
        );
      }
      syncSiteBridgeSize();
      if (engine_) {
        engine_->onResize(clientWidthDip_, clientHeightDip_);
        engine_->ensureLayoutUpToDate();
      }
      return 0;
    }

    case WM_SETCURSOR:
      if (LOWORD(lParam) == HTCLIENT && activeCursor_ != NS_MASON_CURSOR_AUTO) {
        applyWin32Cursor(activeCursor_);
        return TRUE;
      }
      break;

    case WM_CLOSE:
      open_ = false;
      if (engine_) engine_->onCloseRequested();
      DestroyWindow(hwnd_);
      return 0;

    case WM_DESTROY:
      open_ = false;
      hwnd_ = nullptr;
      return 0;

    default:
      break;
  }
  return DefWindowProcW(hwnd_, msg, wParam, lParam);
}

} // namespace ns::desktop
