//
//  NsIOSConnectivity.swift
//  @ns-experiment/core-ios
//
//  Network connectivity backend backed by Apple's Network.NWPathMonitor.
//  Maps NWPath status and interface types to NativeScript connectionType ints (0..5).
//

import Foundation
import Network

@objc(NsIOSConnectivity)
@objcMembers
public final class NsIOSConnectivity: NSObject {
    public static let shared = NsIOSConnectivity()

    public static let connectionTypeNone: Int = 0
    public static let connectionTypeWifi: Int = 1
    public static let connectionTypeMobile: Int = 2
    public static let connectionTypeEthernet: Int = 3
    public static let connectionTypeBluetooth: Int = 4
    public static let connectionTypeVpn: Int = 5

    private let lock = NSLock()
    private let monitorQueue = DispatchQueue(
        label: "org.nativescript.core.ios.connectivity",
        qos: .utility
    )
    private var monitor: NWPathMonitor?
    private var currentType: Int = NsIOSConnectivity.connectionTypeNone
    private var hasReceivedPath: Bool = false
    private var changeCallback: ((Int) -> Void)?

    public override init() {
        super.init()
    }

    deinit {
        stopMonitoring()
    }

    @nonobjc
    public static func classifyPath(_ path: NWPath) -> Int {
        guard path.status == .satisfied else {
            return connectionTypeNone
        }

        let hasTunnelInterface = path.availableInterfaces.contains { iface in
            guard iface.type == .other else { return false }
            let name = iface.name.lowercased()
            return name.hasPrefix("utun") || name.hasPrefix("ipsec") || name.hasPrefix("ppp")
        }
        if hasTunnelInterface {
            return connectionTypeVpn
        }

        if path.usesInterfaceType(.wifi) {
            return connectionTypeWifi
        }
        if path.usesInterfaceType(.cellular) {
            return connectionTypeMobile
        }
        if path.usesInterfaceType(.wiredEthernet) {
            return connectionTypeEthernet
        }
        if path.usesInterfaceType(.other) {
            return connectionTypeVpn
        }

        return connectionTypeNone
    }

    private func ensureMonitorStarted() -> NWPathMonitor {
        lock.lock()
        if let existing = monitor {
            lock.unlock()
            return existing
        }

        let newMonitor = NWPathMonitor()
        monitor = newMonitor
        lock.unlock()

        newMonitor.pathUpdateHandler = { [weak self] path in
            guard let self = self else { return }
            let nextType = Self.classifyPath(path)

            self.lock.lock()
            let previousType = self.currentType
            let hadPath = self.hasReceivedPath
            self.currentType = nextType
            self.hasReceivedPath = true
            let callback = self.changeCallback
            self.lock.unlock()

            if let callback = callback, (!hadPath || nextType != previousType) {
                DispatchQueue.main.async {
                    callback(nextType)
                }
            }
        }

        newMonitor.start(queue: monitorQueue)
        return newMonitor
    }

    @objc(getConnectionType)
    public func getConnectionType() -> Int {
        lock.lock()
        let received = hasReceivedPath
        let cached = currentType
        let existingMonitor = monitor
        lock.unlock()

        if received {
            return cached
        }

        if let existingMonitor = existingMonitor {
            return Self.classifyPath(existingMonitor.currentPath)
        }

        // Perform a bounded initial probe so synchronous callers before startMonitoring()
        // observe the real OS network path rather than an uninitialized default.
        let probe = NWPathMonitor()
        let semaphore = DispatchSemaphore(value: 0)
        let probeLock = NSLock()
        var probedType = Self.connectionTypeNone
        var signaled = false

        probe.pathUpdateHandler = { path in
            let classified = Self.classifyPath(path)
            probeLock.lock()
            if !signaled {
                probedType = classified
                signaled = true
                semaphore.signal()
            }
            probeLock.unlock()
        }

        probe.start(queue: monitorQueue)
        _ = semaphore.wait(timeout: .now() + .milliseconds(150))
        probe.cancel()

        probeLock.lock()
        let result = probedType
        probeLock.unlock()

        lock.lock()
        if !hasReceivedPath {
            currentType = result
        }
        lock.unlock()

        return result
    }

    @objc(startMonitoring:)
    public func startMonitoring(_ callback: @escaping (Int) -> Void) {
        lock.lock()
        changeCallback = callback
        lock.unlock()

        _ = ensureMonitorStarted()
    }

    @objc(stopMonitoring)
    public func stopMonitoring() {
        lock.lock()
        let activeMonitor = monitor
        monitor = nil
        changeCallback = nil
        hasReceivedPath = false
        lock.unlock()

        activeMonitor?.pathUpdateHandler = nil
        activeMonitor?.cancel()
    }
}
