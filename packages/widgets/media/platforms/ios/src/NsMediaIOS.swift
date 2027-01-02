//
//  NsMediaIOS.swift
//  @ns-experiment/widget-media
//
//  UIKit + AVFoundation media widgets (`NsVideoPlayerViewIOS` and `NsImageViewerIOS`)
//  and their `NsIOSWidgetPlugin` implementations (`NsVideoPlayerPluginIOS`, `NsImageViewerPluginIOS`).
//

import Foundation
#if canImport(UIKit)
import UIKit
import AVFoundation
import NsHostIOS

public final class NsVideoPlayerPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/VideoPlayer"
    public let widgetOpcode: Int32 = 0xD6

    private var players: [Int32: NsVideoPlayerViewIOS] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsVideoPlayerPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let view = NsVideoPlayerViewIOS(frame: .zero)
        players[nodeId] = view
        _ = host
        return view
    }

    public func destroyView(nodeId: Int32) {
        if let playerView = players.removeValue(forKey: nodeId) {
            playerView.teardown()
        }
    }

    public func setPropI32(nodeId: Int32, propId: Int32, value: Int32) {
        guard let v = players[nodeId] else { return }
        switch propId {
        case 1: v.setPlaying(value != 0)
        case 2: v.setMuted(value != 0)
        case 3: v.loop = (value != 0)
        case 4: v.seekToMs(Double(max(0, value)))
        default: break
        }
    }

    public func setPropF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let v = players[nodeId], value.isFinite else { return }
        if propId == 4 {
            v.seekToMs(Double(max(0, value)))
        }
        _ = unit
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let v = players[nodeId] else { return }
        if propId == 1 {
            v.setSource(value)
        }
    }
}

public final class NsImageViewerPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/ImageViewer"
    public let widgetOpcode: Int32 = 0xD7

    private var viewers: [Int32: NsImageViewerIOS] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsImageViewerPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let view = NsImageViewerIOS(frame: .zero)
        viewers[nodeId] = view
        _ = host
        return view
    }

    public func destroyView(nodeId: Int32) {
        if let viewer = viewers.removeValue(forKey: nodeId) {
            viewer.cancelLoad()
        }
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let v = viewers[nodeId] else { return }
        if propId == 1 {
            v.setImageUrl(value)
        }
    }
}

public final class NsVideoPlayerViewIOS: UIView {
    private static let allowedSchemes: Set<String> = ["http", "https"]

    private let player = AVPlayer()
    private let playerLayer: AVPlayerLayer
    private var observedItem: AVPlayerItem?
    public var loop: Bool = false

    public override init(frame: CGRect) {
        playerLayer = AVPlayerLayer(player: player)
        super.init(frame: frame)
        playerLayer.videoGravity = .resizeAspect
        layer.addSublayer(playerLayer)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    deinit {
        teardown()
    }

    public func teardown() {
        detachItemObserver()
        player.pause()
        player.replaceCurrentItem(with: nil)
    }

    private func detachItemObserver() {
        if let prev = observedItem {
            NotificationCenter.default.removeObserver(
                self,
                name: .AVPlayerItemDidPlayToEndTime,
                object: prev
            )
            observedItem = nil
        }
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        playerLayer.frame = bounds
    }

    public func setSource(_ src: String) {
        detachItemObserver()
        let trimmed = src.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              Self.allowedSchemes.contains(scheme),
              let host = url.host, !host.isEmpty else {
            player.replaceCurrentItem(with: nil)
            return
        }
        let item = AVPlayerItem(url: url)
        observedItem = item
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleEnded(_:)),
            name: .AVPlayerItemDidPlayToEndTime,
            object: item
        )
        player.replaceCurrentItem(with: item)
    }

    public func setPlaying(_ playing: Bool) {
        if playing { player.play() } else { player.pause() }
    }

    public func setMuted(_ muted: Bool) {
        player.isMuted = muted
    }

    public func seekToMs(_ ms: Double) {
        guard ms.isFinite else { return }
        let time = CMTime(seconds: max(0, ms / 1000.0), preferredTimescale: 600)
        player.seek(to: time)
    }

    @objc private func handleEnded(_ notification: Notification) {
        guard let endedItem = notification.object as? AVPlayerItem,
              endedItem === observedItem,
              endedItem === player.currentItem else {
            return
        }
        if loop {
            player.seek(to: .zero)
            player.play()
        }
    }
}

public final class NsImageViewerIOS: UIScrollView, UIScrollViewDelegate {
    private static let allowedSchemes: Set<String> = ["http", "https"]
    private static let maxResponseBytes: Int = 25 * 1024 * 1024

    private let imageView = UIImageView()
    private var activeTask: URLSessionDataTask?
    private var activeUrl: String?

    public override init(frame: CGRect) {
        super.init(frame: frame)
        minimumZoomScale = 1.0
        maximumZoomScale = 4.0
        delegate = self
        imageView.contentMode = .scaleAspectFit
        addSubview(imageView)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    deinit {
        cancelLoad()
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        if zoomScale == 1.0 {
            imageView.frame = bounds
        }
    }

    public func cancelLoad() {
        activeTask?.cancel()
        activeTask = nil
        activeUrl = nil
    }

    public func setImage(_ image: UIImage?) {
        cancelLoad()
        imageView.image = image
        zoomScale = 1.0
        setNeedsLayout()
    }

    public func setImageUrl(_ urlString: String) {
        cancelLoad()
        let trimmed = urlString.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              Self.allowedSchemes.contains(scheme),
              let host = url.host, !host.isEmpty else {
            imageView.image = nil
            return
        }
        let targetUrl = url.absoluteString
        activeUrl = targetUrl
        let task = URLSession.shared.dataTask(with: url) { [weak self] data, response, error in
            guard error == nil,
                  let http = response as? HTTPURLResponse,
                  (200...299).contains(http.statusCode),
                  http.expectedContentLength < 0 || http.expectedContentLength <= Int64(Self.maxResponseBytes),
                  let data = data,
                  !data.isEmpty,
                  data.count <= Self.maxResponseBytes,
                  let img = UIImage(data: data) else {
                return
            }
            DispatchQueue.main.async { [weak self] in
                guard let self = self, self.activeUrl == targetUrl else { return }
                self.activeTask = nil
                self.imageView.image = img
                self.zoomScale = 1.0
                self.setNeedsLayout()
            }
        }
        activeTask = task
        task.resume()
    }

    public func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        return imageView
    }
}
#endif
