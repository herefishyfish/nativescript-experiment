//
//  NsLegacyGridLayoutIOS.swift
//  @ns-experiment/compat-ios
//
//  Pure-UIKit NativeScript `GridLayout` (`0xB2`) matching `NsLegacyGridLayout.kt`:
//  supports fixed (`dip`/`px`), `auto`, and proportional (`*`, `2*`, etc.) track specs
//  plus `row`, `col`, `rowSpan`, and `colSpan`.
//

import Foundation
#if canImport(UIKit)
import UIKit

public enum NsGridTrackKind {
    case fixed(CGFloat)
    case auto
    case star(CGFloat)
}

public final class NsGridLayoutIOS: NsLegacyLayoutView {
    public private(set) var rowSpecs: [NsGridTrackKind] = [.star(1)]
    public private(set) var colSpecs: [NsGridTrackKind] = [.star(1)]

    public func setRowSpecs(_ spec: String) {
        rowSpecs = NsGridLayoutIOS.parseSpecs(spec)
        setNeedsLayout()
    }

    public func setColumnSpecs(_ spec: String) {
        colSpecs = NsGridLayoutIOS.parseSpecs(spec)
        setNeedsLayout()
    }

    public static func parseSpecs(_ raw: String) -> [NsGridTrackKind] {
        let tokens = raw.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces).lowercased() }.filter { !$0.isEmpty }
        if tokens.isEmpty { return [.star(1)] }
        return tokens.map { tok in
            if tok == "auto" { return .auto }
            if tok == "*" { return .star(1) }
            if tok.hasSuffix("*") {
                let mult = Double(tok.dropLast()) ?? 1.0
                return .star(CGFloat(max(0.001, mult)))
            }
            let numStr = tok.replacingOccurrences(of: "px", with: "").replacingOccurrences(of: "dip", with: "")
            let val = Double(numStr) ?? 0.0
            return .fixed(CGFloat(max(0, val)))
        }
    }

    private func computeTracks(available: CGSize) -> (colSizes: [CGFloat], rowSizes: [CGFloat]) {
        let colCount = max(1, colSpecs.count)
        let rowCount = max(1, rowSpecs.count)
        var colSizes = [CGFloat](repeating: 0, count: colCount)
        var rowSizes = [CGFloat](repeating: 0, count: rowCount)

        // Pass 1: Fixed tracks
        for c in 0..<colCount {
            if case .fixed(let v) = colSpecs[c] { colSizes[c] = v }
        }
        for r in 0..<rowCount {
            if case .fixed(let v) = rowSpecs[r] { rowSizes[r] = v }
        }

        // Pass 2: Auto columns (single-span children)
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let c = min(max(0, lp.col), colCount - 1)
            let cs = max(1, min(lp.colSpan, colCount - c))
            if cs == 1, case .auto = colSpecs[c] {
                let sz = measureChild(child, available: available)
                colSizes[c] = max(colSizes[c], sz.width + lp.margin.left + lp.margin.right)
            }
        }

        // Pass 3: Star columns distribute remaining width
        var fixedAndAutoW: CGFloat = 0
        var totalStarW: CGFloat = 0
        for c in 0..<colCount {
            if case .star(let w) = colSpecs[c] {
                totalStarW += w
            } else {
                fixedAndAutoW += colSizes[c]
            }
        }
        let remW = available.width.isFinite ? max(0, available.width - fixedAndAutoW) : 0
        if totalStarW > 0 {
            for c in 0..<colCount {
                if case .star(let w) = colSpecs[c] {
                    colSizes[c] = remW * (w / totalStarW)
                }
            }
        }

        // Pass 4: Auto rows (measured with resolved column widths)
        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden { continue }
            let r = min(max(0, lp.row), rowCount - 1)
            let rs = max(1, min(lp.rowSpan, rowCount - r))
            if rs == 1, case .auto = rowSpecs[r] {
                let c = min(max(0, lp.col), colCount - 1)
                let cs = max(1, min(lp.colSpan, colCount - c))
                let spanW = (c..<(c + cs)).reduce(CGFloat(0)) { $0 + colSizes[$1] }
                let sz = measureChild(child, available: CGSize(width: spanW, height: available.height))
                rowSizes[r] = max(rowSizes[r], sz.height + lp.margin.top + lp.margin.bottom)
            }
        }

        // Pass 5: Star rows distribute remaining height
        var fixedAndAutoH: CGFloat = 0
        var totalStarH: CGFloat = 0
        for r in 0..<rowCount {
            if case .star(let h) = rowSpecs[r] {
                totalStarH += h
            } else {
                fixedAndAutoH += rowSizes[r]
            }
        }
        let remH = available.height.isFinite ? max(0, available.height - fixedAndAutoH) : 0
        if totalStarH > 0 {
            for r in 0..<rowCount {
                if case .star(let h) = rowSpecs[r] {
                    rowSizes[r] = remH * (h / totalStarH)
                }
            }
        }

        return (colSizes, rowSizes)
    }

    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        let inner = CGSize(
            width: max(0, available.width - pad.left - pad.right),
            height: max(0, available.height - pad.top - pad.bottom)
        )
        let (cols, rows) = computeTracks(available: inner)
        return CGSize(
            width: cols.reduce(0, +) + pad.left + pad.right,
            height: rows.reduce(0, +) + pad.top + pad.bottom
        )
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        let (cols, rows) = computeTracks(available: rect.size)

        var colOffsets = [CGFloat](repeating: rect.minX, count: cols.count + 1)
        for c in 0..<cols.count { colOffsets[c + 1] = colOffsets[c] + cols[c] }
        var rowOffsets = [CGFloat](repeating: rect.minY, count: rows.count + 1)
        for r in 0..<rows.count { rowOffsets[r + 1] = rowOffsets[r] + rows[r] }

        for child in subviews {
            let lp = child.nsLayoutParams
            if lp.collapsed || child.isHidden {
                child.frame = .zero
                continue
            }
            let c = min(max(0, lp.col), cols.count - 1)
            let cs = max(1, min(lp.colSpan, cols.count - c))
            let r = min(max(0, lp.row), rows.count - 1)
            let rs = max(1, min(lp.rowSpan, rows.count - r))

            let x = colOffsets[c]
            let y = rowOffsets[r]
            let w = colOffsets[c + cs] - x
            let h = rowOffsets[r + rs] - y
            arrangeChild(child, in: CGRect(x: x, y: y, width: w, height: h))
        }
    }
}
#endif
