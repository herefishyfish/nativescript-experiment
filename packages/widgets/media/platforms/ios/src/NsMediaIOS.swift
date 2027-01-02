//
//  NsMediaIOS.swift
//  @ns-experiment/widget-media
//
//  UIKit + AVFoundation media widgets (`NsVideoPlayerIOS` and `NsImageViewerIOS`).
//

import Foundation
#if canImport(UIKit)
import UIKit
import AVFoundation
import NsHostIOS

public final class NsVideoPlayerViewIOS: UIView {
    private let player = AVPlayer()
    private let playerLayer: AVPlayerLayer
    public var loop: Bool = false

    public override init(frame: CGRect) {
        playerLayer = AVPlayerLayer(player: player)
        super.init(frame: frame)
        playerLayer.videoGravity = .resizeAspect
        layer.addSublayer(playerLayer)
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(handleEnded),
            name: .AVPlayerItemDidPlayToEndTime,
            object: nil
        )
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    deinit {
        NotificationCenter.default.removeObserver(self)
        player.pause()
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        playerLayer.frame = bounds
    }

    public func setSource(_ src: String) {
        guard let url = URL(string: src) else { return }
        player.replaceCurrentItem(with: AVPlayerItem(url: url))
    }

    public func setPlaying(_ playing: Bool) {
        if playing { player.play() } else { player.pause() }
    }

    public func setMuted(_ muted: Bool) {
        player.isMuted = muted
    }

    public func seekToMs(_ ms: Double) {
        let time = CMTime(seconds: max(0, ms / 1000.0), preferredTimescale: 600)
        player.seek(to: time)
    }

    @objc private func handleEnded() {
        if loop {
            player.seek(to: .zero)
            player.play()
        }
    }
}

public final class NsImageViewerIOS: UIScrollView, UIScrollViewDelegate {
    private let imageView = UIImageView()

    public override init(frame: CGRect) {
        super.init(frame: frame)
        minimumZoomScale = 1.0
        maximumZoomScale = 4.0
        delegate = self
        imageView.contentMode = .scaleAspectFit
        addSubview(imageView)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) not supported") }

    public override func layoutSubviews() {
        super.layoutSubviews()
        if zoomScale == 1.0 {
            imageView.frame = bounds
        }
    }

    public func setImage(_ image: UIImage?) {
        imageView.image = image
        zoomScale = 1.0
        setNeedsLayout()
    }

    public func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        return imageView
    }
}
#endif
