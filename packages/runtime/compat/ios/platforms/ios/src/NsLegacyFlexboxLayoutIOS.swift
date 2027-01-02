//
//  NsLegacyFlexboxLayoutIOS.swift
//  @ns-experiment/compat-ios
//
//  Pure-UIKit NativeScript `FlexboxLayout` (`0xB3`) matching `NsLegacyFlexboxLayout.kt`:
//  supports `flexDirection`, `flexWrap`, `justifyContent`, `alignItems`, `alignSelf`,
//  `flexGrow`, `flexShrink`, `order`, and `gap`.
//

import Foundation
#if canImport(UIKit)
import UIKit

public enum NsFlexDirection: Int32 {
    case row = 0
    case rowReverse = 1
    case column = 2
    case columnReverse = 3

    public var isRow: Bool { self == .row || self == .rowReverse }
    public var isReverse: Bool { self == .rowReverse || self == .columnReverse }
}

public enum NsFlexWrap: Int32 {
    case nowrap = 0
    case wrap = 1
    case wrapReverse = 2
}

public enum NsJustifyContent: Int32 {
    case flexStart = 0
    case flexEnd = 1
    case center = 2
    case spaceBetween = 3
    case spaceAround = 4
    case spaceEvenly = 5
}

public enum NsAlignItems: Int32 {
    case stretch = 0
    case flexStart = 1
    case flexEnd = 2
    case center = 3
}

public final class NsFlexboxLayoutIOS: NsLegacyLayoutView {
    public var flexDirection: NsFlexDirection = .row { didSet { setNeedsLayout() } }
    public var flexWrap: NsFlexWrap = .nowrap { didSet { setNeedsLayout() } }
    public var justifyContent: NsJustifyContent = .flexStart { didSet { setNeedsLayout() } }
    public var alignItems: NsAlignItems = .stretch { didSet { setNeedsLayout() } }
    public var rowGap: CGFloat = 0 { didSet { setNeedsLayout() } }
    public var columnGap: CGFloat = 0 { didSet { setNeedsLayout() } }

    private struct FlexItem {
        let view: UIView
        let lp: NsLegacyLayoutParams
        var baseMain: CGFloat
        var resolvedMain: CGFloat
        var cross: CGFloat
    }

    private func buildLines(in size: CGSize) -> [[FlexItem]] {
        let isRow = flexDirection.isRow
        let limitMain = isRow ? size.width : size.height
        let mainGap = isRow ? columnGap : rowGap
        let ordered = subviews
            .filter { !$0.isHidden && !$0.nsLayoutParams.collapsed }
            .enumerated()
            .sorted { a, b in
                if a.element.nsLayoutParams.order != b.element.nsLayoutParams.order {
                    return a.element.nsLayoutParams.order < b.element.nsLayoutParams.order
                }
                return a.offset < b.offset
            }
            .map { $0.element }

        var lines: [[FlexItem]] = []
        var currentLine: [FlexItem] = []
        var usedMain: CGFloat = 0

        for child in ordered {
            let lp = child.nsLayoutParams
            let sz = measureChild(child, available: size)
            let mMain = isRow ? (sz.width + lp.margin.left + lp.margin.right) : (sz.height + lp.margin.top + lp.margin.bottom)
            let mCross = isRow ? (sz.height + lp.margin.top + lp.margin.bottom) : (sz.width + lp.margin.left + lp.margin.right)
            let gapAdd = currentLine.isEmpty ? 0 : mainGap

            if flexWrap != .nowrap && !currentLine.isEmpty && limitMain.isFinite && usedMain + gapAdd + mMain > limitMain {
                lines.append(currentLine)
                currentLine = []
                usedMain = 0
            }

            let item = FlexItem(view: child, lp: lp, baseMain: mMain, resolvedMain: mMain, cross: mCross)
            usedMain += (currentLine.isEmpty ? 0 : mainGap) + mMain
            currentLine.append(item)
        }
        if !currentLine.isEmpty {
            lines.append(currentLine)
        }
        return lines
    }

    public override func measureSize(fitting available: CGSize) -> CGSize {
        let pad = effectivePadding
        let inner = CGSize(
            width: max(0, available.width - pad.left - pad.right),
            height: max(0, available.height - pad.top - pad.bottom)
        )
        let isRow = flexDirection.isRow
        let mainGap = isRow ? columnGap : rowGap
        let crossGap = isRow ? rowGap : columnGap
        let lines = buildLines(in: inner)

        var maxMain: CGFloat = 0
        var totalCross: CGFloat = 0
        for (idx, line) in lines.enumerated() {
            let lineMain = line.reduce(CGFloat(0)) { $0 + $1.baseMain } + mainGap * CGFloat(max(0, line.count - 1))
            let lineCross = line.map { $0.cross }.max() ?? 0
            maxMain = max(maxMain, lineMain)
            totalCross += lineCross + (idx > 0 ? crossGap : 0)
        }
        return isRow
            ? CGSize(width: maxMain + pad.left + pad.right, height: totalCross + pad.top + pad.bottom)
            : CGSize(width: totalCross + pad.left + pad.right, height: maxMain + pad.top + pad.bottom)
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        let rect = bounds.inset(by: effectivePadding)
        let isRow = flexDirection.isRow
        let containerMain = isRow ? rect.width : rect.height
        let containerCross = isRow ? rect.height : rect.width
        let mainGap = isRow ? columnGap : rowGap
        let crossGap = isRow ? rowGap : columnGap

        var lines = buildLines(in: rect.size)
        if flexWrap == .wrapReverse { lines.reverse() }

        var cursorCross: CGFloat = 0
        let singleLine = lines.count == 1

        for lineIndex in 0..<lines.count {
            var line = lines[lineIndex]
            let gapsTotal = mainGap * CGFloat(max(0, line.count - 1))
            let baseSum = line.reduce(CGFloat(0)) { $0 + $1.baseMain }
            let freeSpace = containerMain - baseSum - gapsTotal

            if freeSpace > 0 {
                let totalGrow = line.reduce(CGFloat(0)) { $0 + max(0, $1.lp.flexGrow) }
                if totalGrow > 0 {
                    for i in 0..<line.count {
                        line[i].resolvedMain += freeSpace * (max(0, line[i].lp.flexGrow) / totalGrow)
                    }
                }
            } else if freeSpace < 0 {
                let totalShrink = line.reduce(CGFloat(0)) { $0 + max(0, $1.lp.flexShrink) * max(1, $1.baseMain) }
                if totalShrink > 0 {
                    for i in 0..<line.count {
                        let factor = (max(0, line[i].lp.flexShrink) * max(1, line[i].baseMain)) / totalShrink
                        line[i].resolvedMain = max(0, line[i].baseMain + freeSpace * factor)
                    }
                }
            }

            if flexDirection.isReverse { line.reverse() }

            let finalSum = line.reduce(CGFloat(0)) { $0 + $1.resolvedMain }
            let rem = max(0, containerMain - finalSum - gapsTotal)
            var cursorMain: CGFloat = 0
            var extraBetween: CGFloat = mainGap
            switch justifyContent {
            case .flexStart:
                cursorMain = 0
            case .flexEnd:
                cursorMain = rem
            case .center:
                cursorMain = rem * 0.5
            case .spaceBetween:
                cursorMain = 0
                extraBetween = line.count > 1 ? mainGap + rem / CGFloat(line.count - 1) : mainGap
            case .spaceAround:
                let padSpace = line.count > 0 ? rem / CGFloat(line.count * 2) : 0
                cursorMain = padSpace
                extraBetween = mainGap + padSpace * 2
            case .spaceEvenly:
                let slotSpace = rem / CGFloat(line.count + 1)
                cursorMain = slotSpace
                extraBetween = mainGap + slotSpace
            }

            let lineCross = singleLine ? containerCross : (line.map { $0.cross }.max() ?? 0)
            for item in line {
                // Wire AlignSelf: 0=auto, 1=stretch, 2=flex-start, 3=flex-end, 4=center, 5=baseline
                let effAlignRaw = item.lp.alignSelf > 0 ? (item.lp.alignSelf - 1) : alignItems.rawValue
                let crossAlign: NsLegacyAlign
                switch effAlignRaw {
                case NsAlignItems.flexStart.rawValue: crossAlign = .start
                case NsAlignItems.flexEnd.rawValue:   crossAlign = .end
                case NsAlignItems.center.rawValue:    crossAlign = .center
                default:                              crossAlign = .stretch
                }

                let slot = isRow
                    ? CGRect(x: rect.minX + cursorMain, y: rect.minY + cursorCross, width: item.resolvedMain, height: lineCross)
                    : CGRect(x: rect.minX + cursorCross, y: rect.minY + cursorMain, width: lineCross, height: item.resolvedMain)
                arrangeChild(
                    item.view,
                    in: slot,
                    defaultHAlign: isRow ? .stretch : crossAlign,
                    defaultVAlign: isRow ? crossAlign : .stretch
                )
                cursorMain += item.resolvedMain + extraBetween
            }
            cursorCross += lineCross + crossGap
        }
    }
}
#endif
