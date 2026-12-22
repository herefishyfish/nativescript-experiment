#if canImport(UIKit)
import Foundation
import UIKit
import NsExperimentIosRuntime

/// Entry point invoked automatically by `NsIosStandardAutoRegister` (`+load`) when linked.
/// Idempotent — safe to call multiple times from Objective-C or Swift bootstrap.
@objc(NsIosStandardRegistration)
public final class NsIosStandardRegistration: NSObject {
    private static let lock = NSLock()
    private static var didRegister = false

    @objc public static func registerAll() {
        lock.lock()
        guard !didRegister else {
            lock.unlock()
            return
        }
        didRegister = true
        lock.unlock()

        NsIosRuntime.registerBackend(NsIosStandardBackend())
        NsIosRuntime.registerWidgetPlugin(NsIosStandardWidgetPlugin())
        NsIosRuntime.registerWidgetPlugin(NsIosPickerWidgetPlugin())
    }
}
#endif
