//
//  NsNavigationIOS.swift
//  @ns-experiment/widget-navigation
//
//  UIKit stack navigation host (`NsFragmentHostIOS`, slide/modal/fade transitions +
//  interactive screen-edge swipe-back) and header ActionBar (`NsActionBarIOS`).
//

import Foundation
#if canImport(UIKit)
import UIKit
import NsHostIOS

public final class NsFragmentHostPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/FragmentHost"
    public let widgetOpcode: Int32 = 0xD4

    private var hosts: [Int32: NsFragmentHostViewIOS] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsFragmentHostPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let view = NsFragmentHostViewIOS(nodeId: nodeId, host: host)
        hosts[nodeId] = view
        return view
    }

    public func destroyView(nodeId: Int32) {
        hosts.removeValue(forKey: nodeId)
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let v = hosts[nodeId] else { return }
        if propId == 1 {
            v.applyStackCommandJson(value)
        }
    }
}

public final class NsFragmentHostViewIOS: UIView {
    private let nodeId: Int32
    private weak var host: NsIOSHostContext?
    private var stack: [UIView] = []

    public init(nodeId: Int32, host: NsIOSHostContext) {
        self.nodeId = nodeId
        self.host = host
        super.init(frame: .zero)
        clipsToBounds = true
        let edgePan = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleEdgePop(_:)))
        edgePan.edges = .left
        addGestureRecognizer(edgePan)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    public override func layoutSubviews() {
        super.layoutSubviews()
        for view in stack {
            view.frame = bounds
        }
    }

    public func push(contentNodeId: Int32, transition: String) {
        guard let view = host?.getNativeView(contentNodeId) else { return }
        view.removeFromSuperview()
        view.frame = bounds
        addSubview(view)
        let prev = stack.last
        stack.append(view)

        let animate = !(host?.reduceMotionEnabled ?? false) && transition != "none"
        guard animate else {
            prev?.isHidden = true
            return
        }

        if transition == "modal" {
            view.transform = CGAffineTransform(translationX: 0, y: bounds.height)
        } else if transition == "fade" {
            view.alpha = 0
        } else {
            view.transform = CGAffineTransform(translationX: bounds.width, y: 0)
        }

        UIView.animate(withDuration: 0.28, delay: 0, options: [.curveEaseOut]) {
            view.transform = .identity
            view.alpha = 1
        } completion: { _ in
            prev?.isHidden = true
        }
    }

    public func pop(transition: String) {
        guard stack.count > 1, let top = stack.popLast(), let revealed = stack.last else { return }
        revealed.isHidden = false
        revealed.frame = bounds

        let animate = !(host?.reduceMotionEnabled ?? false) && transition != "none"
        guard animate else {
            top.removeFromSuperview()
            return
        }

        UIView.animate(withDuration: 0.24, delay: 0, options: [.curveEaseIn]) {
            if transition == "modal" {
                top.transform = CGAffineTransform(translationX: 0, y: self.bounds.height)
            } else if transition == "fade" {
                top.alpha = 0
            } else {
                top.transform = CGAffineTransform(translationX: self.bounds.width, y: 0)
            }
        } completion: { _ in
            top.removeFromSuperview()
            top.transform = .identity
            top.alpha = 1
        }
    }

    public func applyStackCommandJson(_ json: String) {
        guard let data = json.data(using: .utf8),
              let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let op = obj["op"] as? String else { return }
        let transition = (obj["transition"] as? String) ?? "slide"
        if op == "push", let cid = obj["contentNodeId"] as? Int {
            push(contentNodeId: Int32(cid), transition: transition)
        } else if op == "pop" {
            pop(transition: transition)
        }
    }

    @objc private func handleEdgePop(_ rec: UIScreenEdgePanGestureRecognizer) {
        if rec.state == .ended && rec.translation(in: self).x > bounds.width * 0.28 {
            host?.emitValueEvent(nodeId, eventName: "backPop", value: "{}")
        }
    }
}

public final class NsActionBarPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/ActionBar"
    public let widgetOpcode: Int32 = 0xD5

    private var bars: [Int32: UINavigationBar] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsActionBarPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let bar = UINavigationBar(frame: CGRect(x: 0, y: 0, width: 320, height: 44))
        bar.items = [UINavigationItem(title: "")]
        bars[nodeId] = bar
        _ = host
        return bar
    }

    public func destroyView(nodeId: Int32) {
        bars.removeValue(forKey: nodeId)
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let bar = bars[nodeId] else { return }
        if propId == 1 {
            bar.topItem?.title = value
        }
    }
}
#endif
