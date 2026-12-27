#if canImport(UIKit)
import Foundation
import ObjectiveC
import QuartzCore
import UIKit
import NsExperimentIosRuntime

private var actionBarStateKey: UInt8 = 0
private var fragmentHostStateKey: UInt8 = 0

/// Zero-opcode iOS widget plugin registering `"ns/ActionBar"` (`UINavigationBar` / `UIToolbar`)
/// and `"ns/FragmentHost"` (`UINavigationController` / `UIViewController` navigation stack).
@objc(NsIosNavigationPlugin)
public final class NsIosNavigationPlugin: NSObject, NsIosWidgetPlugin {
  public static let widgetActionBar = "ns/ActionBar"
  public static let widgetFragmentHost = "ns/FragmentHost"

  public var pluginName: String { "navigation-ios" }

  public override init() {
    super.init()
  }

  public func register(into registry: NsIosWireRegistry) {
    registerActionBar(into: registry)
    registerFragmentHost(into: registry)
  }

  // MARK: - ns/ActionBar (UINavigationBar)

  private final class ActionBarView: UINavigationBar {
    let navItem = UINavigationItem()
    var titleText: String = ""
    var subtitleText: String = ""
    var tintCol: UIColor = .white
    var bgCol: UIColor = UIColor(red: 0x1E / 255.0, green: 0x29 / 255.0, blue: 0x3B / 255.0, alpha: 1.0)
    var showBack = false
    var actionsJson: String = "[]"
    var actionIds: [Int: String] = [:]
    var emitValue: ((String, String) -> Void)?
    var destroyed = false

    override init(frame: CGRect) {
      super.init(frame: frame)
      isTranslucent = false
      setItems([navItem], animated: false)
      applyAppearance()
    }

    required init?(coder: NSCoder) {
      super.init(coder: coder)
      isTranslucent = false
      setItems([navItem], animated: false)
      applyAppearance()
    }

    override func sizeThatFits(_ size: CGSize) -> CGSize {
      let base = super.sizeThatFits(size)
      return CGSize(width: size.width > 0 ? size.width : base.width, height: max(56, base.height))
    }

    func applyAppearance() {
      let appearance = UINavigationBarAppearance()
      appearance.configureWithOpaqueBackground()
      appearance.backgroundColor = bgCol
      appearance.titleTextAttributes = [.foregroundColor: tintCol]
      standardAppearance = appearance
      scrollEdgeAppearance = appearance
      compactAppearance = appearance
      tintColor = tintCol
      backgroundColor = bgCol
      applyTitleView()
    }

    func applyTitleView() {
      if subtitleText.isEmpty {
        navItem.titleView = nil
        navItem.title = titleText
        return
      }
      let stack = UIStackView()
      stack.axis = .vertical
      stack.alignment = .leading
      stack.spacing = 0
      let titleLabel = UILabel()
      titleLabel.text = titleText
      titleLabel.textColor = tintCol
      titleLabel.font = UIFont.systemFont(ofSize: 17, weight: .semibold)
      let subLabel = UILabel()
      subLabel.text = subtitleText
      subLabel.textColor = tintCol.withAlphaComponent(0.78)
      subLabel.font = UIFont.systemFont(ofSize: 12, weight: .regular)
      stack.addArrangedSubview(titleLabel)
      stack.addArrangedSubview(subLabel)
      navItem.titleView = stack
    }

    func applyBackButton() {
      if !showBack {
        navItem.leftBarButtonItem = nil
        return
      }
      let img = UIImage(systemName: "chevron.backward")
      let item = UIBarButtonItem(
        image: img,
        style: .plain,
        target: self,
        action: #selector(handleBackTap)
      )
      item.tintColor = tintCol
      item.accessibilityLabel = "Navigate up"
      navItem.leftBarButtonItem = item
    }

    func applyActions() {
      actionIds.removeAll()
      let raw = actionsJson.trimmingCharacters(in: .whitespacesAndNewlines)
      guard !raw.isEmpty,
            raw != "[]",
            let data = raw.data(using: .utf8),
            let arr = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
        navItem.rightBarButtonItems = nil
        return
      }
      var items: [UIBarButtonItem] = []
      for (idx, obj) in arr.enumerated() {
        let id = (obj["id"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "action-\(idx)"
        let title = (obj["title"] as? String) ?? id
        let enabled = (obj["enabled"] as? Bool) ?? true
        let tag = idx + 1
        actionIds[tag] = id
        let item = UIBarButtonItem(
          title: title,
          style: .plain,
          target: self,
          action: #selector(handleActionTap(_:))
        )
        item.tag = tag
        item.isEnabled = enabled
        item.tintColor = enabled ? tintCol : tintCol.withAlphaComponent(0.45)
        items.append(item)
      }
      navItem.rightBarButtonItems = items.reversed()
    }

    @objc private func handleBackTap() {
      guard !destroyed else { return }
      emitValue?("navigationTap", "back")
    }

    @objc private func handleActionTap(_ sender: UIBarButtonItem) {
      guard !destroyed else { return }
      let actionId = actionIds[sender.tag] ?? sender.title ?? String(sender.tag)
      emitValue?("actionTap", actionId)
    }
  }

  private func registerActionBar(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetActionBar) { builder in
      builder.create { nodeId, _ in
        let bar = ActionBarView(frame: CGRect(x: 0, y: 0, width: 393, height: 56))
        bar.emitValue = { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        objc_setAssociatedObject(bar, &actionBarStateKey, bar, .OBJC_ASSOCIATION_ASSIGN)
        return bar
      }

      builder.onStrProp("title") { view, value in
        guard let bar = view as? ActionBarView else { return }
        bar.titleText = value
        bar.applyTitleView()
      }

      builder.onStrProp("subtitle") { view, value in
        guard let bar = view as? ActionBarView else { return }
        bar.subtitleText = value
        bar.applyTitleView()
      }

      builder.onColorProp("backgroundColor") { view, argb in
        guard let bar = view as? ActionBarView else { return }
        bar.bgCol = NsIosColor.fromArgb(argb)
        bar.applyAppearance()
      }

      builder.onColorProp("tintColor") { view, argb in
        guard let bar = view as? ActionBarView else { return }
        bar.tintCol = NsIosColor.fromArgb(argb)
        bar.applyAppearance()
        bar.applyBackButton()
        bar.applyActions()
      }

      builder.onBoolProp("showBackButton") { view, show in
        guard let bar = view as? ActionBarView else { return }
        bar.showBack = show
        bar.applyBackButton()
      }

      builder.onStrProp("actionsJson") { view, json in
        guard let bar = view as? ActionBarView else { return }
        bar.actionsJson = json
        bar.applyActions()
      }

      builder.onF32Prop("elevation") { view, value in
        let el = CGFloat(max(0, value))
        view.layer.shadowColor = UIColor.black.cgColor
        view.layer.shadowOffset = CGSize(width: 0, height: el * 0.5)
        view.layer.shadowRadius = el
        view.layer.shadowOpacity = el > 0 ? 0.22 : 0
      }

      builder.onDestroy { view in
        if let bar = view as? ActionBarView {
          bar.destroyed = true
          bar.emitValue = nil
          bar.actionIds.removeAll()
          bar.navItem.leftBarButtonItem = nil
          bar.navItem.rightBarButtonItems = nil
        }
        objc_setAssociatedObject(view, &actionBarStateKey, nil, .OBJC_ASSOCIATION_ASSIGN)
      }
    }
  }

  // MARK: - ns/FragmentHost (UIViewController Navigation Stack)

  private final class NsPageViewController: UIViewController {
    let pageKey: String
    let pageNodeId: Int32
    var onActive: (() -> Void)?
    var onDestroyed: (() -> Void)?

    init(pageKey: String, pageNodeId: Int32) {
      self.pageKey = pageKey
      self.pageNodeId = pageNodeId
      super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) {
      self.pageKey = ""
      self.pageNodeId = 0
      super.init(coder: coder)
    }

    override func viewDidLoad() {
      super.viewDidLoad()
      attachPageNodeView()
    }

    override func viewDidAppear(_ animated: Bool) {
      super.viewDidAppear(animated)
      onActive?()
    }

    override func viewDidLayoutSubviews() {
      super.viewDidLayoutSubviews()
      guard let pageView = NsIosRuntime.shared.getNativeUIView(pageNodeId) else { return }
      if pageView.superview === view {
        let size = view.bounds.size
        if size.width > 0 && size.height > 0 {
          NsIosRuntime.shared.layoutSubtreeRoot(pageNodeId, widthDp: Float(size.width), heightDp: Float(size.height))
          pageView.frame = view.bounds
        }
      }
    }

    func attachPageNodeView() {
      guard pageNodeId > 0, let pageView = NsIosRuntime.shared.getNativeUIView(pageNodeId) else { return }
      if pageView.superview !== view {
        pageView.removeFromSuperview()
        pageView.frame = view.bounds
        pageView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(pageView)
      }
    }

    deinit {
      onDestroyed?()
    }
  }

  private final class FragmentHostController: NSObject {
    let containerView: UIView
    let navController: UINavigationController
    let emitValue: (String, String) -> Void
    private var stackEntries: [(key: String, nodeId: Int32, addToBackStack: Bool, vc: NsPageViewController)] = []
    private var destroyed = false

    init(containerView: UIView, emitValue: @escaping (String, String) -> Void) {
      self.containerView = containerView
      self.navController = UINavigationController()
      self.emitValue = emitValue
      super.init()
      navController.isNavigationBarHidden = true
      navController.view.frame = containerView.bounds
      navController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
      containerView.addSubview(navController.view)
    }

    func enqueueCommandJson(_ rawJson: String) {
      guard !destroyed,
            let data = rawJson.data(using: .utf8),
            let cmd = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
            let op = cmd["op"] as? String else {
        return
      }
      execute(op: op, cmd: cmd)
    }

    private func makePageVC(key: String, nodeId: Int32) -> NsPageViewController {
      NsIosRuntime.shared.registerSubtreeRoot(nodeId)
      let vc = NsPageViewController(pageKey: key, pageNodeId: nodeId)
      vc.onActive = { [weak self] in
        guard let self = self, !self.destroyed else { return }
        self.emitJson(eventName: "fragmentActive", payload: [
          "key": key,
          "nodeId": nodeId,
          "backStackCount": max(0, self.stackEntries.count - 1),
        ])
      }
      vc.onDestroyed = { [weak self] in
        NsIosRuntime.shared.unregisterSubtreeRoot(nodeId)
        guard let self = self, !self.destroyed else { return }
        self.emitJson(eventName: "fragmentDestroyed", payload: [
          "key": key,
          "nodeId": nodeId,
        ])
      }
      return vc
    }

    private func applyTransition(_ transition: String, isPop: Bool) {
      let anim = CATransition()
      anim.duration = 0.28
      anim.timingFunction = CAMediaTimingFunction(name: .easeInEaseOut)
      switch transition {
      case "fade", "fade-through", "shared-axis-z":
        anim.type = .fade
      case "modal":
        anim.type = isPop ? .reveal : .moveIn
        anim.subtype = isPop ? .fromBottom : .fromTop
      case "slide", "shared-axis-x":
        anim.type = .push
        anim.subtype = isPop ? .fromLeft : .fromRight
      default:
        return
      }
      navController.view.layer.add(anim, forKey: kCATransition)
    }

    private func emitJson(eventName: String, payload: [String: Any]) {
      guard let data = try? JSONSerialization.data(withJSONObject: payload),
            let str = String(data: data, encoding: .utf8) else {
        return
      }
      emitValue(eventName, str)
    }

    private func execute(op: String, cmd: [String: Any]) {
      switch op {
      case "setRoot":
        guard let key = cmd["key"] as? String, !key.isEmpty,
              let nodeId = (cmd["nodeId"] as? NSNumber)?.int32Value, nodeId > 0 else { return }
        let vc = makePageVC(key: key, nodeId: nodeId)
        stackEntries = [(key, nodeId, false, vc)]
        navController.setViewControllers([vc], animated: false)

      case "push":
        guard let key = cmd["key"] as? String, !key.isEmpty,
              let nodeId = (cmd["nodeId"] as? NSNumber)?.int32Value, nodeId > 0 else { return }
        let transition = (cmd["transition"] as? String) ?? "slide"
        let addToBackStack = (cmd["addToBackStack"] as? Bool) ?? true
        let vc = makePageVC(key: key, nodeId: nodeId)
        applyTransition(transition, isPop: false)
        stackEntries.append((key, nodeId, addToBackStack, vc))
        navController.pushViewController(vc, animated: false)

      case "pop":
        let count = max(1, (cmd["count"] as? NSNumber)?.intValue ?? 1)
        guard stackEntries.count > 1 else { return }
        let actual = min(count, stackEntries.count - 1)
        let transition = (cmd["transition"] as? String) ?? "slide"
        applyTransition(transition, isPop: true)
        var poppedTop = stackEntries.last!
        for _ in 0..<actual {
          poppedTop = stackEntries.removeLast()
        }
        let targetVCs = stackEntries.map { $0.vc }
        navController.setViewControllers(targetVCs, animated: false)
        emitJson(eventName: "fragmentPop", payload: [
          "key": poppedTop.key,
          "nodeId": poppedTop.nodeId,
          "remainingKeys": stackEntries.map { $0.key },
          "backStackCount": max(0, stackEntries.count - 1),
        ])

      case "replace":
        guard let key = cmd["key"] as? String, !key.isEmpty,
              let nodeId = (cmd["nodeId"] as? NSNumber)?.int32Value, nodeId > 0 else { return }
        let transition = (cmd["transition"] as? String) ?? "fade"
        let addToBackStack = (cmd["addToBackStack"] as? Bool) ?? (stackEntries.count > 1)
        if !stackEntries.isEmpty {
          stackEntries.removeLast()
        }
        let vc = makePageVC(key: key, nodeId: nodeId)
        applyTransition(transition, isPop: false)
        stackEntries.append((key, nodeId, addToBackStack, vc))
        navController.setViewControllers(stackEntries.map { $0.vc }, animated: false)

      case "popToRoot":
        guard stackEntries.count > 1 else { return }
        let transition = (cmd["transition"] as? String) ?? "slide"
        applyTransition(transition, isPop: true)
        let poppedTop = stackEntries.last!
        stackEntries = [stackEntries[0]]
        navController.setViewControllers([stackEntries[0].vc], animated: false)
        emitJson(eventName: "fragmentPop", payload: [
          "key": poppedTop.key,
          "nodeId": poppedTop.nodeId,
          "remainingKeys": stackEntries.map { $0.key },
          "backStackCount": 0,
        ])

      case "clearHistory":
        let keepActive = (cmd["keepActive"] as? Bool) ?? true
        if keepActive, let top = stackEntries.last {
          stackEntries = [(top.key, top.nodeId, false, top.vc)]
          navController.setViewControllers([top.vc], animated: false)
        } else {
          stackEntries.removeAll()
          navController.setViewControllers([], animated: false)
        }

      default:
        break
      }
    }

    func destroy() {
      guard !destroyed else { return }
      destroyed = true
      for entry in stackEntries {
        NsIosRuntime.shared.unregisterSubtreeRoot(entry.nodeId)
      }
      stackEntries.removeAll()
      navController.setViewControllers([], animated: false)
      navController.view.removeFromSuperview()
    }
  }

  private func registerFragmentHost(into registry: NsIosWireRegistry) {
    registry.registerWidget(Self.widgetFragmentHost) { builder in
      builder.create { nodeId, _ in
        let container = UIView(frame: .zero)
        let ctrl = FragmentHostController(containerView: container) { eventName, value in
          builder.emitValueEvent(nodeId: nodeId, eventName: eventName, value: value)
        }
        objc_setAssociatedObject(container, &fragmentHostStateKey, ctrl, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return container
      }

      builder.onStrProp("commandJson") { view, json in
        (objc_getAssociatedObject(view, &fragmentHostStateKey) as? FragmentHostController)?
          .enqueueCommandJson(json)
      }

      builder.onColorProp("backgroundColor") { view, argb in
        view.backgroundColor = NsIosColor.fromArgb(argb)
      }

      builder.onDestroy { view in
        (objc_getAssociatedObject(view, &fragmentHostStateKey) as? FragmentHostController)?.destroy()
        objc_setAssociatedObject(view, &fragmentHostStateKey, nil, .OBJC_ASSOCIATION_RETAIN_NONATOMIC)
      }
    }
  }
}
#endif
