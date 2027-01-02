//
//  NsIOSSettings.swift
//  @ns-experiment/core-ios
//
//  Key-value persistent settings backend backed by Apple Foundation.UserDefaults.
//

import Foundation

@objc(NsIOSSettings)
@objcMembers
public final class NsIOSSettings: NSObject {
    public static let shared = NsIOSSettings()

    private let defaults: UserDefaults
    private let suiteName: String?

    public convenience override init() {
        self.init(defaults: .standard, suiteName: nil)
    }

    @objc(initWithDefaults:suiteName:)
    public init(defaults: UserDefaults, suiteName: String?) {
        self.defaults = defaults
        self.suiteName = suiteName
        super.init()
    }

    @objc(hasKey:)
    public func hasKey(_ key: String) -> Bool {
        return defaults.object(forKey: key) != nil
    }

    @objc(getBoolean:)
    public func getBoolean(_ key: String) -> NSNumber? {
        guard defaults.object(forKey: key) != nil else {
            return nil
        }
        return NSNumber(value: defaults.bool(forKey: key))
    }

    @objc(setBoolean:value:)
    public func setBoolean(_ key: String, value: Bool) {
        defaults.set(value, forKey: key)
    }

    @objc(getString:)
    public func getString(_ key: String) -> String? {
        guard defaults.object(forKey: key) != nil else {
            return nil
        }
        return defaults.string(forKey: key)
    }

    @objc(setString:value:)
    public func setString(_ key: String, value: String) {
        defaults.set(value, forKey: key)
    }

    @objc(getNumber:)
    public func getNumber(_ key: String) -> NSNumber? {
        guard defaults.object(forKey: key) != nil else {
            return nil
        }
        return NSNumber(value: defaults.double(forKey: key))
    }

    @objc(setNumber:value:)
    public func setNumber(_ key: String, value: Double) {
        defaults.set(value, forKey: key)
    }

    @objc(remove:)
    public func remove(_ key: String) {
        defaults.removeObject(forKey: key)
    }

    @objc(clear)
    public func clear() {
        if let domain = suiteName ?? Bundle.main.bundleIdentifier {
            defaults.removePersistentDomain(forName: domain)
        } else {
            for key in defaults.dictionaryRepresentation().keys {
                defaults.removeObject(forKey: key)
            }
        }
        _ = defaults.synchronize()
    }

    @objc(flush)
    public func flush() -> Bool {
        return defaults.synchronize()
    }

    @objc(getAllKeys)
    public func getAllKeys() -> [String] {
        return Array(defaults.dictionaryRepresentation().keys)
    }
}
