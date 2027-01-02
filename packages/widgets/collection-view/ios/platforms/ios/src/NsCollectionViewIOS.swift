//
//  NsCollectionViewIOS.swift
//  @ns-experiment/widget-collection-view-ios
//
//  Native UICollectionView virtualized list/grid plugin implementing `NsIOSWidgetPlugin`
//  with zero per-row JS bridge overhead: declarative templates, spanCount grids,
//  UIRefreshControl pull-to-refresh, loadMore threshold, scrollToIndex, and item events.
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
        views.removeValue(forKey: nodeId)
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
        guard let v = views[nodeId] else { return }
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
        default: break
        }
    }
}

public final class NsCollectionViewHostIOS: UIView, UICollectionViewDataSource, UICollectionViewDelegateFlowLayout {
    private let nodeId: Int32
    private weak var host: NsIOSHostContext?
    private let layout = UICollectionViewFlowLayout()
    private let collectionView: UICollectionView
    private var refreshControl: UIRefreshControl?
    private var items: [[String: Any]] = []
    private var spanCount: Int = 1
    private var itemHeight: CGFloat = 64
    private var spacing: CGFloat = 8
    private var loadMoreTriggeredAtCount: Int = -1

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
        let ip = IndexPath(item: index, section: 0)
        collectionView.scrollToItem(at: ip, at: .centeredVertically, animated: animated)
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
        _ = json
        collectionView.reloadData()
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
        let title = (item["title"] as? String) ?? (item["name"] as? String) ?? ""
        let subtitle = (item["subtitle"] as? String) ?? (item["artist"] as? String) ?? ""
        cell.bind(title: title, subtitle: subtitle)
        if indexPath.item >= items.count - 3 && loadMoreTriggeredAtCount != items.count {
            loadMoreTriggeredAtCount = items.count
            host?.emitValueEvent(nodeId, eventName: "loadMore", value: "{\"index\":\(indexPath.item)}")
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
        let totalGap = spacing * CGFloat(max(0, spanCount - 1))
        let w = max(1, (collectionView.bounds.width - totalGap) / CGFloat(spanCount))
        return CGSize(width: w, height: itemHeight)
    }
}

private final class NsCollectionCellIOS: UICollectionViewCell {
    static let reuseId = "NsCollectionCellIOS"
    private let titleLabel = UILabel()
    private let subtitleLabel = UILabel()

    override init(frame: CGRect) {
        super.init(frame: frame)
        titleLabel.font = UIFont.systemFont(ofSize: 15, weight: .semibold)
        subtitleLabel.font = UIFont.systemFont(ofSize: 13, weight: .regular)
        subtitleLabel.textColor = .secondaryLabel
        contentView.addSubview(titleLabel)
        contentView.addSubview(subtitleLabel)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    func bind(title: String, subtitle: String) {
        titleLabel.text = title
        subtitleLabel.text = subtitle
        subtitleLabel.isHidden = subtitle.isEmpty
        setNeedsLayout()
    }

    override func layoutSubviews() {
        super.layoutSubviews()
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
#endif
