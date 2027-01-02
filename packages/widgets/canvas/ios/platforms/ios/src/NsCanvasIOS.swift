//
//  NsCanvasIOS.swift
//  @ns-experiment/widget-canvas-ios
//
//  Native UIKit + CoreGraphics 2D Canvas plugin implementing `NsIOSWidgetPlugin`.
//  Decodes the canonical `CNV1` (`0x31564E43`) binary command buffer in one crossing
//  per frame using `UnsafeRawBufferPointer.loadUnaligned` little-endian reads.
//

import Foundation
#if canImport(UIKit)
import UIKit
import CoreGraphics
import NsHostIOS

public enum NsCanvasCnv1Constants {
    public static let magic: UInt32 = 0x3156_4E43 // "CNV1"
    public static let version: UInt16 = 1
    public static let headerBytes: Int = 16
}

public enum NsCanvasOpIOS: UInt8 {
    case clear           = 0x01
    case setFillColor    = 0x02
    case setStrokeColor  = 0x03
    case setLineWidth    = 0x04
    case setGlobalAlpha  = 0x05
    case save            = 0x06
    case restore         = 0x07
    case translate       = 0x08
    case scale           = 0x09
    case rotate          = 0x0A
    case clipRect        = 0x0B
    case fillRect        = 0x0C
    case strokeRect      = 0x0D
    case fillRoundedRect = 0x0E
    case fillCircle      = 0x0F
    case strokeCircle    = 0x10
    case drawLine        = 0x11
    case beginPath       = 0x12
    case moveTo          = 0x13
    case lineTo          = 0x14
    case quadTo          = 0x15
    case cubicTo         = 0x16
    case closePath       = 0x17
    case fillPath        = 0x18
    case strokePath      = 0x19
}

public final class NsCanvasPluginIOS: NSObject, NsIOSWidgetPlugin {
    public let widgetName: String = "ns/Canvas"
    public let widgetOpcode: Int32 = 0xA6

    private var views: [Int32: NsCanvasViewIOS] = [:]

    public static func registerShared() {
        NsIOSRuntime.shared.registerWidgetPlugin(NsCanvasPluginIOS())
    }

    public func createView(nodeId: Int32, host: NsIOSHostContext) -> UIView {
        let view = NsCanvasViewIOS(nodeId: nodeId, host: host)
        views[nodeId] = view
        return view
    }

    public func destroyView(nodeId: Int32) {
        views.removeValue(forKey: nodeId)?.removeFromSuperview()
    }

    public func setPropI32(nodeId: Int32, propId: Int32, value: Int32) {
        guard let view = views[nodeId] else { return }
        switch propId {
        case 4: // CONTEXT_TYPE
            view.contextType = value
        case 5: // REQUEST_FRAME
            view.setNeedsDisplay()
        default:
            break
        }
    }

    public func setPropF32(nodeId: Int32, propId: Int32, value: Float, unit: Int32) {
        guard let view = views[nodeId], value.isFinite else { return }
        _ = unit
        switch propId {
        case 1: // WIDTH
            view.logicalWidth = CGFloat(max(0, value))
        case 2: // HEIGHT
            view.logicalHeight = CGFloat(max(0, value))
        case 3: // PIXEL_RATIO
            view.contentScaleFactor = CGFloat(max(0.5, value))
        default:
            break
        }
    }

    public func setPropStr(nodeId: Int32, propId: Int32, value: String) {
        guard let view = views[nodeId] else { return }
        if propId == 6, let decoded = Data(base64Encoded: value) {
            view.submitCommands(decoded)
        }
    }

    /// Zero-base64 direct binary `CNV1` frame submission (1 buffer crossing per frame).
    public func submitCommands(nodeId: Int32, data: Data) {
        views[nodeId]?.submitCommands(data)
    }
}

public final class NsCanvasViewIOS: UIView {
    public let nodeId: Int32
    private weak var host: NsIOSHostContext?

    public var contextType: Int32 = 0
    public var logicalWidth: CGFloat = 0
    public var logicalHeight: CGFloat = 0
    private var latestCommands: Data?

    public init(nodeId: Int32, host: NsIOSHostContext) {
        self.nodeId = nodeId
        self.host = host
        super.init(frame: .zero)
        isOpaque = false
        backgroundColor = .clear
        contentMode = .redraw
        contentScaleFactor = host.displayScale
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    public func submitCommands(_ data: Data) {
        latestCommands = data
        setNeedsDisplay()
    }

    public override func draw(_ rect: CGRect) {
        guard let data = latestCommands, let ctx = UIGraphicsGetCurrentContext() else {
            return
        }
        let targetSize = CGSize(
            width: bounds.width > 0 ? bounds.width : logicalWidth,
            height: bounds.height > 0 ? bounds.height : logicalHeight
        )
        _ = NsCanvasDecoderIOS.render(commands: data, into: ctx, size: targetSize)
    }
}

public enum NsCanvasDecoderIOS {
    @inline(__always)
    private static func readU16LE(_ raw: UnsafeRawBufferPointer, at offset: Int) -> UInt16 {
        UInt16(littleEndian: raw.loadUnaligned(fromByteOffset: offset, as: UInt16.self))
    }

    @inline(__always)
    private static func readU32LE(_ raw: UnsafeRawBufferPointer, at offset: Int) -> UInt32 {
        UInt32(littleEndian: raw.loadUnaligned(fromByteOffset: offset, as: UInt32.self))
    }

    @inline(__always)
    private static func readF32LE(_ raw: UnsafeRawBufferPointer, at offset: Int) -> CGFloat {
        let bits = readU32LE(raw, at: offset)
        return CGFloat(Float32(bitPattern: bits))
    }

    @inline(__always)
    private static func rgbaColor(_ rgba: UInt32) -> CGColor {
        let r = CGFloat((rgba >> 24) & 0xFF) / 255.0
        let g = CGFloat((rgba >> 16) & 0xFF) / 255.0
        let b = CGFloat((rgba >> 8) & 0xFF) / 255.0
        let a = CGFloat(rgba & 0xFF) / 255.0
        return UIColor(red: r, green: g, blue: b, alpha: a).cgColor
    }

    /// Decodes a packed `CNV1` binary command buffer and renders directly into `CGContext`.
    @discardableResult
    public static func render(commands: Data, into ctx: CGContext, size: CGSize) -> Bool {
        return commands.withUnsafeBytes { raw -> Bool in
            guard raw.count >= NsCanvasCnv1Constants.headerBytes else { return false }
            let magic = readU32LE(raw, at: 0)
            guard magic == NsCanvasCnv1Constants.magic else { return false }
            let version = readU16LE(raw, at: 4)
            guard version == NsCanvasCnv1Constants.version else { return false }
            let expectedCount = readU32LE(raw, at: 8)
            let byteLength = Int(readU32LE(raw, at: 12))
            guard byteLength >= NsCanvasCnv1Constants.headerBytes, byteLength <= raw.count else {
                return false
            }

            ctx.saveGState()
            defer { ctx.restoreGState() }

            var fillColor = rgbaColor(0x0000_00FF)
            var strokeColor = rgbaColor(0x0000_00FF)
            ctx.setFillColor(fillColor)
            ctx.setStrokeColor(strokeColor)
            ctx.setLineWidth(1.0)
            ctx.setLineCap(.round)
            ctx.setLineJoin(.round)

            var stateDepth = 0
            var offset = NsCanvasCnv1Constants.headerBytes
            var executed: UInt32 = 0

            while offset < byteLength {
                let opByte = raw[offset]
                offset += 1
                guard let op = NsCanvasOpIOS(rawValue: opByte) else { return false }

                switch op {
                case .clear:
                    guard offset + 4 <= byteLength else { return false }
                    let rgba = readU32LE(raw, at: offset)
                    offset += 4
                    ctx.saveGState()
                    ctx.setBlendMode(.copy)
                    ctx.setAlpha(1.0)
                    ctx.setFillColor(rgbaColor(rgba))
                    ctx.fill(CGRect(origin: .zero, size: size))
                    ctx.restoreGState()

                case .setFillColor:
                    guard offset + 4 <= byteLength else { return false }
                    fillColor = rgbaColor(readU32LE(raw, at: offset))
                    offset += 4
                    ctx.setFillColor(fillColor)

                case .setStrokeColor:
                    guard offset + 4 <= byteLength else { return false }
                    strokeColor = rgbaColor(readU32LE(raw, at: offset))
                    offset += 4
                    ctx.setStrokeColor(strokeColor)

                case .setLineWidth:
                    guard offset + 4 <= byteLength else { return false }
                    let w = max(0, readF32LE(raw, at: offset))
                    offset += 4
                    ctx.setLineWidth(w)

                case .setGlobalAlpha:
                    guard offset + 4 <= byteLength else { return false }
                    let a = min(1, max(0, readF32LE(raw, at: offset)))
                    offset += 4
                    ctx.setAlpha(a)

                case .save:
                    ctx.saveGState()
                    stateDepth += 1

                case .restore:
                    guard stateDepth > 0 else { return false }
                    ctx.restoreGState()
                    stateDepth -= 1

                case .translate:
                    guard offset + 8 <= byteLength else { return false }
                    let tx = readF32LE(raw, at: offset)
                    let ty = readF32LE(raw, at: offset + 4)
                    offset += 8
                    ctx.translateBy(x: tx, y: ty)

                case .scale:
                    guard offset + 8 <= byteLength else { return false }
                    let sx = readF32LE(raw, at: offset)
                    let sy = readF32LE(raw, at: offset + 4)
                    offset += 8
                    ctx.scaleBy(x: sx, y: sy)

                case .rotate:
                    guard offset + 4 <= byteLength else { return false }
                    let rad = readF32LE(raw, at: offset)
                    offset += 4
                    ctx.rotate(by: rad)

                case .clipRect:
                    guard offset + 16 <= byteLength else { return false }
                    let rect = CGRect(
                        x: readF32LE(raw, at: offset),
                        y: readF32LE(raw, at: offset + 4),
                        width: readF32LE(raw, at: offset + 8),
                        height: readF32LE(raw, at: offset + 12)
                    )
                    offset += 16
                    ctx.clip(to: rect)

                case .fillRect:
                    guard offset + 16 <= byteLength else { return false }
                    let rect = CGRect(
                        x: readF32LE(raw, at: offset),
                        y: readF32LE(raw, at: offset + 4),
                        width: readF32LE(raw, at: offset + 8),
                        height: readF32LE(raw, at: offset + 12)
                    )
                    offset += 16
                    ctx.fill(rect)

                case .strokeRect:
                    guard offset + 16 <= byteLength else { return false }
                    let rect = CGRect(
                        x: readF32LE(raw, at: offset),
                        y: readF32LE(raw, at: offset + 4),
                        width: readF32LE(raw, at: offset + 8),
                        height: readF32LE(raw, at: offset + 12)
                    )
                    offset += 16
                    ctx.stroke(rect)

                case .fillRoundedRect:
                    guard offset + 20 <= byteLength else { return false }
                    let x = readF32LE(raw, at: offset)
                    let y = readF32LE(raw, at: offset + 4)
                    let w = readF32LE(raw, at: offset + 8)
                    let h = readF32LE(raw, at: offset + 12)
                    let r = min(max(0, readF32LE(raw, at: offset + 16)), min(w * 0.5, h * 0.5))
                    offset += 20
                    if w > 0 && h > 0 {
                        let path = CGPath(
                            roundedRect: CGRect(x: x, y: y, width: w, height: h),
                            cornerWidth: r,
                            cornerHeight: r,
                            transform: nil
                        )
                        ctx.addPath(path)
                        ctx.fillPath()
                    }

                case .fillCircle:
                    guard offset + 12 <= byteLength else { return false }
                    let cx = readF32LE(raw, at: offset)
                    let cy = readF32LE(raw, at: offset + 4)
                    let r = max(0, readF32LE(raw, at: offset + 8))
                    offset += 12
                    if r > 0 {
                        ctx.fillEllipse(in: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
                    }

                case .strokeCircle:
                    guard offset + 12 <= byteLength else { return false }
                    let cx = readF32LE(raw, at: offset)
                    let cy = readF32LE(raw, at: offset + 4)
                    let r = max(0, readF32LE(raw, at: offset + 8))
                    offset += 12
                    if r > 0 {
                        ctx.strokeEllipse(in: CGRect(x: cx - r, y: cy - r, width: r * 2, height: r * 2))
                    }

                case .drawLine:
                    guard offset + 16 <= byteLength else { return false }
                    let x1 = readF32LE(raw, at: offset)
                    let y1 = readF32LE(raw, at: offset + 4)
                    let x2 = readF32LE(raw, at: offset + 8)
                    let y2 = readF32LE(raw, at: offset + 12)
                    offset += 16
                    ctx.beginPath()
                    ctx.move(to: CGPoint(x: x1, y: y1))
                    ctx.addLine(to: CGPoint(x: x2, y: y2))
                    ctx.strokePath()

                case .beginPath:
                    ctx.beginPath()

                case .moveTo:
                    guard offset + 8 <= byteLength else { return false }
                    let x = readF32LE(raw, at: offset)
                    let y = readF32LE(raw, at: offset + 4)
                    offset += 8
                    ctx.move(to: CGPoint(x: x, y: y))

                case .lineTo:
                    guard offset + 8 <= byteLength else { return false }
                    let x = readF32LE(raw, at: offset)
                    let y = readF32LE(raw, at: offset + 4)
                    offset += 8
                    ctx.addLine(to: CGPoint(x: x, y: y))

                case .quadTo:
                    guard offset + 16 <= byteLength else { return false }
                    let cx = readF32LE(raw, at: offset)
                    let cy = readF32LE(raw, at: offset + 4)
                    let x = readF32LE(raw, at: offset + 8)
                    let y = readF32LE(raw, at: offset + 12)
                    offset += 16
                    ctx.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: cx, y: cy))

                case .cubicTo:
                    guard offset + 24 <= byteLength else { return false }
                    let c1x = readF32LE(raw, at: offset)
                    let c1y = readF32LE(raw, at: offset + 4)
                    let c2x = readF32LE(raw, at: offset + 8)
                    let c2y = readF32LE(raw, at: offset + 12)
                    let x = readF32LE(raw, at: offset + 16)
                    let y = readF32LE(raw, at: offset + 20)
                    offset += 24
                    ctx.addCurve(
                        to: CGPoint(x: x, y: y),
                        control1: CGPoint(x: c1x, y: c1y),
                        control2: CGPoint(x: c2x, y: c2y)
                    )

                case .closePath:
                    ctx.closePath()

                case .fillPath:
                    ctx.fillPath()

                case .strokePath:
                    ctx.strokePath()
                }
                executed += 1
            }

            while stateDepth > 0 {
                ctx.restoreGState()
                stateDepth -= 1
            }

            return executed == expectedCount
        }
    }
}
#endif
