//
//  NsCollectionViewIOS.swift
//  @ns-experiment/widget-collection-view-ios
//
//  Native UICollectionView virtualized list/grid plugin implementing `NsIOSWidgetPlugin`
//  with zero per-row JS bridge overhead: declarative templates, spanCount grids,
//  UIRefreshControl pull-to-refresh, loadMore threshold, orientation-aware scrollToIndex,
//  and item/action events.
//

import Foundation
#if canImport(UIKit)
import UIKit
import NsHostIOS

public final class NsCollectionViewPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/CollectionView"
    public let widgetOpcode: Int32 = 0xD0

    private var views: [Int32: NsCollectionViewHostIOS] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsCollectionViewPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let v = NsCollectionViewHostIOS(nodeId: nodeId, host: host)
        views[nodeId] = v
        return v
    }

    public func destroyView(nodeId: Int32) {
        views.removeValue(forKey: nodeId)?.removeFromSuperview()
    }

    public func setPropI32(nodeId: Int32, propId: Int32, value: Int32) {
        guard let v = views[nodeId] else { return }
        switch propId {
        case 1: v.setSpanCount(Int(max(1, value)))
        case 2: v.setHorizontal(value == 1)
        case 3: v.setPullToRefreshEnabled(value != 0)
        case 4: v.setRefreshing(value != 0)
        case 5: v.scrollToIndex(Int(max(0, value)), animated: true)
        default: break
        }
    }

    public func setPropF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let v = views[nodeId], value.isFinite else { return }
        switch propId {
        case 1: v.setItemHeight(CGFloat(max(24, value)))
        case 2: v.setSpacing(CGFloat(max(0, value)))
        default: _ = unit
        }
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let v = views[nodeId] else { return }
        switch propId {
        case 1: v.setItemsJson(value)
        case 2: v.setTemplatesJson(value)
        case 3: v.setTemplateKeyField(value)
        default: break
        }
    }
}

// MARK: - Declarative Template Model

private struct NsCvTemplate {
    let name: String
    let spanFull: Bool
    let spanSize: Int
    let height: CGFloat?
    let root: NsCvNodeSpec
}

private struct NsCvNodeSpec {
    let type: String
    let bind: String?
    let text: String?
    let src: String?
    let fontSize: CGFloat?
    let bold: Bool
    let italic: Bool
    let color: UIColor?
    let colorBind: String?
    let bgColor: UIColor?
    let bgBind: String?
    let visibleBind: String?
    let opacityBind: String?
    let hideWhenEmpty: Bool
    let cornerRadius: CGFloat
    let maxLines: Int
    let align: NSTextAlignment?
    let width: CGFloat?
    let height: CGFloat?
    let gap: CGFloat
    let padding: UIEdgeInsets
    let tapAction: String?
    let children: [NsCvNodeSpec]

    static func parse(_ dict: [String: Any]) -> NsCvNodeSpec? {
        guard let type = dict["type"] as? String else { return nil }
        let childrenArr = (dict["children"] as? [[String: Any]]) ?? []
        let parsedChildren = childrenArr.compactMap { NsCvNodeSpec.parse($0) }
        let pad = parseInsets(dict["padding"],
                              left: dict["paddingLeft"],
                              top: dict["paddingTop"],
                              right: dict["paddingRight"],
                              bottom: dict["paddingBottom"])
        let alignStr = (dict["align"] as? String)?.lowercased()
        let align: NSTextAlignment?
        switch alignStr {
        case "center": align = .center
        case "right", "end": align = .right
        case "left", "start": align = .left
        default: align = nil
        }

        return NsCvNodeSpec(
            type: type.lowercased(),
            bind: dict["bind"] as? String,
            text: dict["text"] as? String,
            src: dict["src"] as? String,
            fontSize: parseNumber(dict["fontSize"]),
            bold: (dict["bold"] as? Bool) ?? false,
            italic: (dict["italic"] as? Bool) ?? false,
            color: parseColor(dict["color"]),
            colorBind: dict["colorBind"] as? String,
            bgColor: parseColor(dict["bgColor"] ?? dict["backgroundColor"]),
            bgBind: dict["bgBind"] as? String,
            visibleBind: dict["visibleBind"] as? String,
            opacityBind: dict["opacityBind"] as? String,
            hideWhenEmpty: (dict["hideWhenEmpty"] as? Bool) ?? (type.lowercased() == "badge"),
            cornerRadius: max(0, parseNumber(dict["cornerRadius"]) ?? 0),
            maxLines: Int(parseNumber(dict["maxLines"]) ?? 0),
            align: align,
            width: parseNumber(dict["width"]),
            height: parseNumber(dict["height"]),
            gap: max(0, parseNumber(dict["gap"]) ?? 4),
            padding: pad,
            tapAction: dict["tapAction"] as? String,
            children: parsedChildren
        )
    }

    static func parseNumber(_ value: Any?) -> CGFloat? {
        if let n = value as? NSNumber {
            let d = n.doubleValue
            return d.isFinite ? CGFloat(d) : nil
        }
        if let s = value as? String, let d = Double(s), d.isFinite {
            return CGFloat(d)
        }
        return nil
    }

    static func parseInsets(_ raw: Any?, left: Any?, top: Any?, right: Any?, bottom: Any?) -> UIEdgeInsets {
        var inset = UIEdgeInsets.zero
        if let n = parseNumber(raw) {
            inset = UIEdgeInsets(top: n, left: n, bottom: n, right: n)
        } else if let arr = raw as? [Any] {
            if arr.count == 2, let v = parseNumber(arr[0]), let h = parseNumber(arr[1]) {
                inset = UIEdgeInsets(top: v, left: h, bottom: v, right: h)
            } else if arr.count >= 4,
                      let t = parseNumber(arr[0]),
                      let r = parseNumber(arr[1]),
                      let b = parseNumber(arr[2]),
                      let l = parseNumber(arr[3]) {
                inset = UIEdgeInsets(top: t, left: l, bottom: b, right: r)
            }
        } else if let obj = raw as? [String: Any] {
            inset = UIEdgeInsets(
                top: parseNumber(obj["top"]) ?? 0,
                left: parseNumber(obj["left"]) ?? 0,
                bottom: parseNumber(obj["bottom"]) ?? 0,
                right: parseNumber(obj["right"]) ?? 0
            )
        }
        if let l = parseNumber(left) { inset.left = l }
        if let t = parseNumber(top) { inset.top = t }
        if let r = parseNumber(right) { inset.right = r }
        if let b = parseNumber(bottom) { inset.bottom = b }
        return inset
    }

    static func parseColor(_ raw: Any?) -> UIColor? {
        if let n = raw as? NSNumber {
            let u = UInt32(truncatingIfNeeded: n.int64Value)
            let a = CGFloat((u >> 24) & 0xFF) / 255.0
            let r = CGFloat((u >> 16) & 0xFF) / 255.0
            let g = CGFloat((u >> 8) & 0xFF) / 255.0
            let b = CGFloat(u & 0xFF) / 255.0
            return UIColor(red: r, green: g, blue: b, alpha: a)
        }
        guard let str = raw as? String else { return nil }
        let s = str.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if s == "transparent" { return .clear }
        guard s.hasPrefix("#") else { return nil }
        let hex = String(s.dropFirst())
        if hex.count == 6, let rgb = UInt32(hex, radix: 16) {
            return UIColor(
                red: CGFloat((rgb >> 16) & 0xFF) / 255.0,
                green: CGFloat((rgb >> 8) & 0xFF) / 255.0,
                blue: CGFloat(rgb & 0xFF) / 255.0,
                alpha: 1.0
            )
        }
        if hex.count == 8, let argb = UInt32(hex, radix: 16) {
            return UIColor(
                red: CGFloat((argb >> 16) & 0xFF) / 255.0,
                green: CGFloat((argb >> 8) & 0xFF) / 255.0,
                blue: CGFloat(argb & 0xFF) / 255.0,
                alpha: CGFloat((argb >> 24) & 0xFF) / 255.0
            )
        }
        return nil
    }
}

private func resolveField(_ item: [String: Any], path: String) -> Any? {
    if !path.contains(".") {
        return item[path]
    }
    var current: Any? = item
    for segment in path.split(separator: ".") {
        guard let dict = current as? [String: Any] else { return nil }
        current = dict[String(segment)]
    }
    return current
}

private func stringifyValue(_ value: Any?) -> String {
    if let s = value as? String { return s }
    if let n = value as? NSNumber { return n.stringValue }
    return ""
}

// MARK: - Host Collection View

public final class NsCollectionViewHostIOS: UIView, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private let nodeId: Int32
    private weak var host: NsIOSHostContext?
    private let layout = UICollectionViewFlowLayout()
    private let collectionView: UICollectionView
    private var refreshControl: UIRefreshControl?
    private var items: [[String: Any]] = []
    private var templates: [String: NsCvTemplate] = [:]
    private var templatesVersion: Int = 0
    private var defaultTemplateName: String?
    private var templateKeyField: String = "template"
    private var spanCount: Int = 1
    private var itemHeight: CGFloat = 64
    private var spacing: CGFloat = 8
    private var loadMoreTriggeredAtCount: Int = -1
    private var pendingScroll: (index: Int, animated: Bool)?

    public init(nodeId: Int32, host: NsIOSHostContext) {
        self.nodeId = nodeId
        self.host = host
        layout.minimumLineSpacing = 8
        layout.minimumInteritemSpacing = 8
        collectionView = UICollectionView(frame: .zero, collectionViewLayout: layout)
        super.init(frame: .zero)
        collectionView.backgroundColor = .clear
        collectionView.dataSource = self
        collectionView.delegate = self
        collectionView.register(NsCollectionCellIOS.self, forCellWithReuseIdentifier: NsCollectionCellIOS.reuseId)
        addSubview(collectionView)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    public override func layoutSubviews() {
        super.layoutSubviews()
        collectionView.frame = bounds
        layout.invalidateLayout()
        if let pending = pendingScroll, !collectionView.bounds.isEmpty {
            pendingScroll = nil
            scrollToIndex(pending.index, animated: pending.animated)
        }
    }

    public func setSpanCount(_ count: Int) {
        spanCount = max(1, count)
        layout.invalidateLayout()
    }

    public func setHorizontal(_ horizontal: Bool) {
        layout.scrollDirection = horizontal ? .horizontal : .vertical
        layout.invalidateLayout()
    }

    public func setItemHeight(_ height: CGFloat) {
        itemHeight = height
        layout.invalidateLayout()
    }

    public func setSpacing(_ gap: CGFloat) {
        spacing = gap
        layout.minimumLineSpacing = gap
        layout.minimumInteritemSpacing = gap
        layout.invalidateLayout()
    }

    public func setTemplateKeyField(_ field: String) {
        let trimmed = field.trimmingCharacters(in: .whitespacesAndNewlines)
        templateKeyField = trimmed.isEmpty ? "template" : trimmed
        collectionView.reloadData()
    }

    public func setPullToRefreshEnabled(_ enabled: Bool) {
        if enabled && refreshControl == nil {
            let rc = UIRefreshControl()
            rc.addTarget(self, action: #selector(handleRefresh), for: .valueChanged)
            collectionView.refreshControl = rc
            refreshControl = rc
        } else if !enabled {
            collectionView.refreshControl = nil
            refreshControl = nil
        }
    }

    public func setRefreshing(_ refreshing: Bool) {
        if refreshing { refreshControl?.beginRefreshing() }
        else { refreshControl?.endRefreshing() }
    }

    public func scrollToIndex(_ index: Int, animated: Bool) {
        guard index >= 0 && index < items.count else { return }
        guard collectionView.bounds.width > 0 && collectionView.bounds.height > 0 else {
            pendingScroll = (index, animated)
            return
        }
        guard collectionView.numberOfItems(inSection: 0) > index else {
            pendingScroll = (index, animated)
            return
        }
        let ip = IndexPath(item: index, section: 0)
        let position: UICollectionView.ScrollPosition =
            (layout.scrollDirection == .horizontal) ? .centeredHorizontally : .centeredVertically
        collectionView.scrollToItem(at: ip, at: position, animated: animated)
    }

    public func setItemsJson(_ json: String) {
        guard let data = json.data(using: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
            return
        }
        items = parsed
        loadMoreTriggeredAtCount = -1
        collectionView.reloadData()
    }

    public func setTemplatesJson(_ json: String) {
        guard let data = json.data(using: .utf8),
              let parsed = try? JSONSerialization.jsonObject(with: data) else {
            return
        }
        var compiled: [String: NsCvTemplate] = [:]
        var firstName: String?

        func registerTemplate(name: String, entry: [String: Any]) {
            let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmed.isEmpty else { return }
            let rootDict = (entry["root"] as? [String: Any]) ?? entry
            guard let rootSpec = NsCvNodeSpec.parse(rootDict) else { return }
            let spanFull = (entry["spanSize"] as? String)?.lowercased() == "full"
            let spanSize = max(1, Int(NsCvNodeSpec.parseNumber(entry["spanSize"]) ?? 1))
            let height = NsCvNodeSpec.parseNumber(entry["height"])
            compiled[trimmed] = NsCvTemplate(
                name: trimmed,
                spanFull: spanFull,
                spanSize: spanSize,
                height: (height != nil && height! > 0) ? height : nil,
                root: rootSpec
            )
            if firstName == nil { firstName = trimmed }
        }

        if let arr = parsed as? [[String: Any]] {
            for entry in arr {
                let name = (entry["name"] as? String) ?? "default"
                registerTemplate(name: name, entry: entry)
            }
        } else if let map = parsed as? [String: [String: Any]] {
            for (key, entry) in map.sorted(by: { $0.key < $1.key }) {
                let name = (entry["name"] as? String) ?? key
                registerTemplate(name: name, entry: entry)
            }
        }

        templates = compiled
        templatesVersion += 1
        defaultTemplateName = compiled["default"] != nil ? "default" : firstName
        collectionView.reloadData()
    }

    private func templateForItem(_ item: [String: Any]) -> NsCvTemplate? {
        guard !templates.isEmpty else { return nil }
        if let key = item[templateKeyField] as? String, let tpl = templates[key] {
            return tpl
        }
        if let def = defaultTemplateName, let tpl = templates[def] {
            return tpl
        }
        return nil
    }

    @objc private func handleRefresh() {
        host?.emitValueEvent(nodeId, eventName: "refresh", value: "{}")
    }

    public func collectionView(_ collectionView: UICollectionView, numberOfItemsInSection section: Int) -> Int {
        return items.count
    }

    public func collectionView(_ collectionView: UICollectionView, cellForItemAt indexPath: IndexPath) -> UICollectionViewCell {
        let cell = collectionView.dequeueReusableCell(withReuseIdentifier: NsCollectionCellIOS.reuseId, for: indexPath) as! NsCollectionCellIOS
        let item = items[indexPath.item]
        let idx = indexPath.item

        if let tpl = templateForItem(item) {
            cell.bind(template: tpl, templateVersion: templatesVersion, item: item) { [weak self] action in
                guard let self = self else { return }
                self.host?.emitValueEvent(self.nodeId, eventName: "itemAction", value: "\(idx):\(action)")
            }
        } else {
            let title = (item["title"] as? String) ?? (item["name"] as? String) ?? ""
            let subtitle = (item["subtitle"] as? String) ?? (item["artist"] as? String) ?? ""
            cell.bindFallback(title: title, subtitle: subtitle)
        }

        if idx >= items.count - 3 && loadMoreTriggeredAtCount != items.count {
            loadMoreTriggeredAtCount = items.count
            host?.emitValueEvent(nodeId, eventName: "loadMore", value: "{\"index\":\(idx)}")
        }
        return cell
    }

    public func collectionView(_ collectionView: UICollectionView, didSelectItemAt indexPath: IndexPath) {
        host?.emitValueEvent(nodeId, eventName: "itemTap", value: "{\"index\":\(indexPath.item)}")
    }

    public func collectionView(
        _ collectionView: UICollectionView,
        layout collectionViewLayout: UICollectionViewLayout,
        sizeForItemAt indexPath: IndexPath
    ) -> CGSize {
        let tpl = (indexPath.item < items.count) ? templateForItem(items[indexPath.item]) : nil
        let resolvedHeight = tpl?.height ?? itemHeight
        let totalGap = spacing * CGFloat(max(0, spanCount - 1))

        if layout.scrollDirection == .horizontal {
            let availH = max(1, collectionView.bounds.height)
            let cellH = (tpl?.spanFull == true)
                ? availH
                : max(1, (availH - totalGap) / CGFloat(spanCount))
            let cellW = max(1, tpl?.root.width ?? resolvedHeight)
            return CGSize(width: cellW, height: cellH)
        }

        let availW = max(1, collectionView.bounds.width)
        if tpl?.spanFull == true || spanCount <= 1 {
            return CGSize(width: availW, height: resolvedHeight)
        }
        let colW = max(1, (availW - totalGap) / CGFloat(spanCount))
        let effSpan = min(spanCount, max(1, tpl?.spanSize ?? 1))
        let cellW = colW * CGFloat(effSpan) + spacing * CGFloat(effSpan - 1)
        return CGSize(width: cellW, height: resolvedHeight)
    }
}

// MARK: - Compiled Template Cell

private final class NsCollectionCellIOS: UICollectionViewCell {
    static let reuseId = "NsCollectionCellIOS"
    private static let allowedSchemes: Set<String> = ["http", "https"]
    private static let maxImageBytes = 10 * 1024 * 1024

    private struct BoundSlot {
        let spec: NsCvNodeSpec
        let view: UIView
    }

    private let titleLabel = UILabel()
    private let subtitleLabel = UILabel()
    private var templateRootView: UIView?
    private var boundTemplateName: String?
    private var boundTemplateVersion: Int = -1
    private var slots: [BoundSlot] = []
    private var actionHandler: ((String) -> Void)?
    private var imageHandles: [ObjectIdentifier: NsIOSImageFetchHandle] = [:]
    private var imageTokens: [ObjectIdentifier: UUID] = [:]

    override init(frame: CGRect) {
        super.init(frame: frame)
        titleLabel.font = UIFont.systemFont(ofSize: 15, weight: .semibold)
        subtitleLabel.font = UIFont.systemFont(ofSize: 13, weight: .regular)
        subtitleLabel.textColor = .secondaryLabel
        contentView.addSubview(titleLabel)
        contentView.addSubview(subtitleLabel)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    override func prepareForReuse() {
        super.prepareForReuse()
        cancelImageTasks()
        actionHandler = nil
    }

    private func cancelImageTasks() {
        for handle in imageHandles.values {
            handle.cancel()
        }
        imageHandles.removeAll()
        imageTokens.removeAll()
    }

    func bindFallback(title: String, subtitle: String) {
        cancelImageTasks()
        templateRootView?.isHidden = true
        titleLabel.isHidden = false
        titleLabel.text = title
        subtitleLabel.text = subtitle
        subtitleLabel.isHidden = subtitle.isEmpty
        setNeedsLayout()
    }

    func bind(template: NsCvTemplate, templateVersion: Int, item: [String: Any], onAction: @escaping (String) -> Void) {
        cancelImageTasks()
        actionHandler = onAction
        titleLabel.isHidden = true
        subtitleLabel.isHidden = true

        if boundTemplateName != template.name || boundTemplateVersion != templateVersion || templateRootView == nil {
            templateRootView?.removeFromSuperview()
            slots.removeAll()
            let built = buildView(for: template.root)
            built.translatesAutoresizingMaskIntoConstraints = false
            contentView.addSubview(built)
            NSLayoutConstraint.activate([
                built.leadingAnchor.constraint(equalTo: contentView.leadingAnchor),
                built.trailingAnchor.constraint(equalTo: contentView.trailingAnchor),
                built.topAnchor.constraint(equalTo: contentView.topAnchor),
                built.bottomAnchor.constraint(equalTo: contentView.bottomAnchor),
            ])
            templateRootView = built
            boundTemplateName = template.name
            boundTemplateVersion = templateVersion
        }
        templateRootView?.isHidden = false

        for slot in slots {
            applySlot(slot, item: item)
        }
    }

    private func buildView(for spec: NsCvNodeSpec) -> UIView {
        let view: UIView
        switch spec.type {
        case "row", "col":
            let stack = UIStackView()
            stack.axis = (spec.type == "row") ? .horizontal : .vertical
            stack.spacing = spec.gap
            stack.alignment = (spec.type == "row") ? .center : .fill
            stack.distribution = .fill
            if spec.padding != .zero {
                stack.isLayoutMarginsRelativeArrangement = true
                stack.layoutMargins = spec.padding
            }
            for child in spec.children {
                stack.addArrangedSubview(buildView(for: child))
            }
            view = stack
        case "box":
            let box = UIView()
            for child in spec.children {
                let sub = buildView(for: child)
                sub.translatesAutoresizingMaskIntoConstraints = false
                box.addSubview(sub)
                NSLayoutConstraint.activate([
                    sub.leadingAnchor.constraint(equalTo: box.leadingAnchor, constant: spec.padding.left),
                    sub.trailingAnchor.constraint(equalTo: box.trailingAnchor, constant: -spec.padding.right),
                    sub.topAnchor.constraint(equalTo: box.topAnchor, constant: spec.padding.top),
                    sub.bottomAnchor.constraint(equalTo: box.bottomAnchor, constant: -spec.padding.bottom),
                ])
            }
            view = box
        case "image":
            let iv = UIImageView()
            iv.contentMode = .scaleAspectFill
            iv.clipsToBounds = true
            view = iv
        case "badge":
            let lbl = UILabel()
            lbl.font = makeFont(size: spec.fontSize ?? 11, bold: spec.bold, italic: spec.italic)
            lbl.textColor = spec.color ?? .white
            lbl.textAlignment = spec.align ?? .center
            lbl.backgroundColor = spec.bgColor ?? .systemBlue
            lbl.layer.cornerRadius = spec.cornerRadius > 0 ? spec.cornerRadius : 8
            lbl.layer.masksToBounds = true
            lbl.text = spec.text
            view = lbl
        default: // "text"
            let lbl = UILabel()
            lbl.font = makeFont(size: spec.fontSize ?? 14, bold: spec.bold, italic: spec.italic)
            lbl.textColor = spec.color ?? .label
            lbl.numberOfLines = spec.maxLines > 0 ? spec.maxLines : 0
            if let align = spec.align { lbl.textAlignment = align }
            lbl.text = spec.text
            view = lbl
        }

        if let bg = spec.bgColor, spec.type != "badge" {
            view.backgroundColor = bg
        }
        if spec.cornerRadius > 0 {
            view.layer.cornerRadius = spec.cornerRadius
            view.layer.masksToBounds = true
        }
        if let w = spec.width, w > 0 {
            view.widthAnchor.constraint(equalToConstant: w).isActive = true
        }
        if let h = spec.height, h > 0 {
            view.heightAnchor.constraint(equalToConstant: h).isActive = true
        }
        if let action = spec.tapAction, !action.isEmpty {
            view.isUserInteractionEnabled = true
            let tap = NsCvActionTapRecognizer(actionName: action, target: self, action: #selector(handleSlotTap(_:)))
            view.addGestureRecognizer(tap)
        }

        slots.append(BoundSlot(spec: spec, view: view))
        return view
    }

    private func applySlot(_ slot: BoundSlot, item: [String: Any]) {
        let spec = slot.spec
        let view = slot.view

        if let visKey = spec.visibleBind {
            let raw = resolveField(item, path: visKey)
            if let b = raw as? Bool {
                view.isHidden = !b
            } else if let s = raw as? String {
                let lower = s.lowercased()
                view.isHidden = (lower == "hidden" || lower == "gone" || lower == "false" || lower == "0")
            } else {
                view.isHidden = (raw == nil)
            }
        } else {
            view.isHidden = false
        }

        if let opKey = spec.opacityBind, let n = NsCvNodeSpec.parseNumber(resolveField(item, path: opKey)) {
            view.alpha = max(0, min(1, n))
        } else {
            view.alpha = 1
        }

        if let bgKey = spec.bgBind, let c = NsCvNodeSpec.parseColor(resolveField(item, path: bgKey)) {
            view.backgroundColor = c
        } else if let staticBg = spec.bgColor {
            view.backgroundColor = staticBg
        }

        switch spec.type {
        case "text", "badge":
            if let lbl = view as? UILabel {
                let resolvedText: String
                if let bindKey = spec.bind {
                    resolvedText = stringifyValue(resolveField(item, path: bindKey))
                } else {
                    resolvedText = spec.text ?? ""
                }
                lbl.text = resolvedText
                if spec.type == "badge" && spec.hideWhenEmpty && resolvedText.isEmpty {
                    lbl.isHidden = true
                }
                if let colorKey = spec.colorBind, let c = NsCvNodeSpec.parseColor(resolveField(item, path: colorKey)) {
                    lbl.textColor = c
                } else if let staticColor = spec.color {
                    lbl.textColor = staticColor
                }
            }
        case "image":
            if let iv = view as? UIImageView {
                let src = spec.bind.map { stringifyValue(resolveField(item, path: $0)) } ?? (spec.src ?? "")
                loadImage(src, into: iv)
            }
        default:
            break
        }
    }

    private func loadImage(_ src: String, into imageView: UIImageView) {
        let key = ObjectIdentifier(imageView)
        imageHandles.removeValue(forKey: key)?.cancel()
        let token = UUID()
        imageTokens[key] = token

        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            imageView.image = nil
            return
        }
        if trimmed.hasPrefix("res://") {
            imageView.image = UIImage(named: String(trimmed.dropFirst("res://".count)))
            return
        }
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              Self.allowedSchemes.contains(scheme),
              let host = url.host, !host.isEmpty else {
            imageView.image = nil
            return
        }
        imageView.image = nil
        let handle = NsIOSBoundedImageFetcher.shared.fetchImage(
            url: url,
            maxBytes: Self.maxImageBytes,
            token: token
        ) { [weak self, weak imageView] img, completedToken in
            DispatchQueue.main.async { [weak self, weak imageView] in
                guard let self = self, let iv = imageView, self.imageTokens[key] == completedToken else { return }
                self.imageHandles.removeValue(forKey: key)
                if let img = img {
                    iv.image = img
                }
            }
        }
        imageHandles[key] = handle
    }

    private func makeFont(size: CGFloat, bold: Bool, italic: Bool) -> UIFont {
        if bold && italic, let desc = UIFont.systemFont(ofSize: size).fontDescriptor.withSymbolicTraits([.traitBold, .traitItalic]) {
            return UIFont(descriptor: desc, size: size)
        }
        if bold { return UIFont.systemFont(ofSize: size, weight: .bold) }
        if italic { return UIFont.italicSystemFont(ofSize: size) }
        return UIFont.systemFont(ofSize: size, weight: .regular)
    }

    @objc private func handleSlotTap(_ rec: NsCvActionTapRecognizer) {
        actionHandler?(rec.actionName)
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        guard templateRootView == nil || templateRootView?.isHidden == true else { return }
        let pad: CGFloat = 12
        let w = max(0, contentView.bounds.width - pad * 2)
        if subtitleLabel.isHidden {
            titleLabel.frame = CGRect(x: pad, y: 0, width: w, height: contentView.bounds.height)
        } else {
            let mid = contentView.bounds.height * 0.5
            titleLabel.frame = CGRect(x: pad, y: 6, width: w, height: mid - 6)
            subtitleLabel.frame = CGRect(x: pad, y: mid, width: w, height: mid - 6)
        }
    }
}

private final class NsCvActionTapRecognizer: UITapGestureRecognizer {
    let actionName: String
    init(actionName: String, target: Any?, action sel: Selector?) {
        self.actionName = actionName
        super.init(target: target, action: sel)
    }
}
#endif
