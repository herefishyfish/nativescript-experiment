//
//  NsIOSFileSystem.swift
//  @ns-experiment/core-ios
//
//  Synchronous iOS file system backend backed by Apple Foundation.FileManager.default.
//

import Foundation

@objc(NsIOSFileSystem)
@objcMembers
public final class NsIOSFileSystem: NSObject {
    public static let shared = NsIOSFileSystem()

    private let fileManager: FileManager

    public convenience override init() {
        self.init(fileManager: .default)
    }

    @objc(initWithFileManager:)
    public init(fileManager: FileManager) {
        self.fileManager = fileManager
        super.init()
    }

    public var documentsPath: String {
        if let url = fileManager.urls(for: .documentDirectory, in: .userDomainMask).first {
            return url.path
        }
        return (NSHomeDirectory() as NSString).appendingPathComponent("Documents")
    }

    public var externalDocumentsPath: String {
        return documentsPath
    }

    public var cachesPath: String {
        if let url = fileManager.urls(for: .cachesDirectory, in: .userDomainMask).first {
            return url.path
        }
        return Self.trimTrailingSlash(NSTemporaryDirectory())
    }

    public var tempPath: String {
        let tmp = Self.trimTrailingSlash(fileManager.temporaryDirectory.path)
        return tmp.isEmpty ? cachesPath : tmp
    }

    public var bundlePath: String {
        return Bundle.main.bundlePath
    }

    public var currentAppPath: String {
        let appDir = (Bundle.main.bundlePath as NSString).appendingPathComponent("app")
        var isDir: ObjCBool = false
        if fileManager.fileExists(atPath: appDir, isDirectory: &isDir), isDir.boolValue {
            return appDir
        }
        return Bundle.main.bundlePath
    }

    private static func trimTrailingSlash(_ path: String) -> String {
        if path.count > 1 && path.hasSuffix("/") {
            return String(path.dropLast())
        }
        return path
    }

    private static func resolveEncoding(_ encoding: String) -> String.Encoding {
        switch encoding.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "ascii":
            return .ascii
        case "latin1", "iso-8859-1", "isolatin1":
            return .isoLatin1
        case "utf-16le", "utf16le":
            return .utf16LittleEndian
        case "utf-16be", "utf16be":
            return .utf16BigEndian
        case "utf-16", "utf16":
            return .utf16
        default:
            return .utf8
        }
    }

    private func ensureParentDirectory(for targetPath: String) throws {
        let parent = (targetPath as NSString).deletingLastPathComponent
        guard !parent.isEmpty && parent != "/" else { return }
        if !fileManager.fileExists(atPath: parent) {
            try fileManager.createDirectory(
                atPath: parent,
                withIntermediateDirectories: true,
                attributes: nil
            )
        }
    }

    @objc(exists:)
    public func exists(_ targetPath: String) -> Bool {
        return fileManager.fileExists(atPath: targetPath)
    }

    @objc(isFolder:)
    public func isFolder(_ targetPath: String) -> Bool {
        var isDir: ObjCBool = false
        return fileManager.fileExists(atPath: targetPath, isDirectory: &isDir) && isDir.boolValue
    }

    @objc(isFile:)
    public func isFile(_ targetPath: String) -> Bool {
        var isDir: ObjCBool = false
        return fileManager.fileExists(atPath: targetPath, isDirectory: &isDir) && !isDir.boolValue
    }

    @objc(ensureFolder:error:)
    public func ensureFolder(_ folderPath: String) throws {
        if isFolder(folderPath) {
            return
        }
        try fileManager.createDirectory(
            atPath: folderPath,
            withIntermediateDirectories: true,
            attributes: nil
        )
    }

    @objc(ensureFile:error:)
    public func ensureFile(_ filePath: String) throws {
        if isFolder(filePath) {
            throw NSError(
                domain: NSCocoaErrorDomain,
                code: NSFileWriteUnknownError,
                userInfo: [NSLocalizedDescriptionKey: "Path exists as a folder, not a file: \(filePath)"]
            )
        }
        try ensureParentDirectory(for: filePath)
        if !fileManager.fileExists(atPath: filePath) {
            guard fileManager.createFile(atPath: filePath, contents: Data(), attributes: nil) else {
                throw NSError(
                    domain: NSCocoaErrorDomain,
                    code: NSFileWriteUnknownError,
                    userInfo: [NSLocalizedDescriptionKey: "Failed to create file: \(filePath)"]
                )
            }
        }
    }

    @objc(readBytes:error:)
    public func readBytes(_ filePath: String) throws -> Data {
        guard isFile(filePath), let data = fileManager.contents(atPath: filePath) else {
            throw NSError(
                domain: NSCocoaErrorDomain,
                code: NSFileReadNoSuchFileError,
                userInfo: [NSLocalizedDescriptionKey: "File not found: \(filePath)"]
            )
        }
        return data
    }

    @objc(writeBytes:data:error:)
    public func writeBytes(_ filePath: String, data: Data) throws {
        if isFolder(filePath) {
            throw NSError(
                domain: NSCocoaErrorDomain,
                code: NSFileWriteUnknownError,
                userInfo: [NSLocalizedDescriptionKey: "Path exists as a folder, not a file: \(filePath)"]
            )
        }
        try ensureParentDirectory(for: filePath)
        try data.write(to: URL(fileURLWithPath: filePath), options: .atomic)
    }

    @objc(appendBytes:data:error:)
    public func appendBytes(_ filePath: String, data: Data) throws {
        if isFolder(filePath) {
            throw NSError(
                domain: NSCocoaErrorDomain,
                code: NSFileWriteUnknownError,
                userInfo: [NSLocalizedDescriptionKey: "Path exists as a folder, not a file: \(filePath)"]
            )
        }
        if !fileManager.fileExists(atPath: filePath) {
            try writeBytes(filePath, data: data)
            return
        }
        guard let handle = FileHandle(forWritingAtPath: filePath) else {
            throw NSError(
                domain: NSCocoaErrorDomain,
                code: NSFileWriteNoPermissionError,
                userInfo: [NSLocalizedDescriptionKey: "Unable to open file for appending: \(filePath)"]
            )
        }
        defer { try? handle.close() }
        _ = try handle.seekToEnd()
        try handle.write(contentsOf: data)
    }

    @objc(readText:encoding:error:)
    public func readText(_ filePath: String, encoding: String) throws -> String {
        let data = try readBytes(filePath)
        let resolvedEncoding = Self.resolveEncoding(encoding)
        if let decoded = String(data: data, encoding: resolvedEncoding) {
            return decoded
        }
        return String(decoding: data, as: UTF8.self)
    }

    @objc(writeText:content:encoding:error:)
    public func writeText(_ filePath: String, content: String, encoding: String) throws {
        let resolvedEncoding = Self.resolveEncoding(encoding)
        let data = content.data(using: resolvedEncoding) ?? Data(content.utf8)
        try writeBytes(filePath, data: data)
    }

    @objc(appendText:content:encoding:error:)
    public func appendText(_ filePath: String, content: String, encoding: String) throws {
        let resolvedEncoding = Self.resolveEncoding(encoding)
        let data = content.data(using: resolvedEncoding) ?? Data(content.utf8)
        try appendBytes(filePath, data: data)
    }

    @objc(copyFile:destPath:error:)
    public func copyFile(_ srcPath: String, destPath: String) throws {
        try ensureParentDirectory(for: destPath)
        if fileManager.fileExists(atPath: destPath) {
            try fileManager.removeItem(atPath: destPath)
        }
        try fileManager.copyItem(atPath: srcPath, toPath: destPath)
    }

    @objc(rename:newPath:error:)
    public func rename(_ oldPath: String, newPath: String) throws {
        if oldPath == newPath {
            return
        }
        try ensureParentDirectory(for: newPath)
        if fileManager.fileExists(atPath: newPath) {
            try fileManager.removeItem(atPath: newPath)
        }
        try fileManager.moveItem(atPath: oldPath, toPath: newPath)
    }

    @objc(remove:error:)
    public func remove(_ targetPath: String) throws {
        guard fileManager.fileExists(atPath: targetPath) else {
            return
        }
        try fileManager.removeItem(atPath: targetPath)
    }

    @objc(clearFolder:error:)
    public func clearFolder(_ folderPath: String) throws {
        guard isFolder(folderPath) else {
            return
        }
        let entries = try fileManager.contentsOfDirectory(atPath: folderPath)
        for name in entries {
            let childPath = (folderPath as NSString).appendingPathComponent(name)
            try fileManager.removeItem(atPath: childPath)
        }
    }

    @objc(listEntries:error:)
    public func listEntries(_ folderPath: String) throws -> [[String: Any]] {
        guard isFolder(folderPath) else {
            return []
        }
        let names = try fileManager.contentsOfDirectory(atPath: folderPath).sorted()
        return names.map { name in
            let fullPath = (folderPath as NSString).appendingPathComponent(name)
            return [
                "name": name,
                "path": fullPath,
                "isFolder": isFolder(fullPath),
            ]
        }
    }

    @objc(getSize:)
    public func getSize(_ filePath: String) -> Int64 {
        guard let attrs = try? fileManager.attributesOfItem(atPath: filePath),
              let size = attrs[.size] as? NSNumber else {
            return 0
        }
        return size.int64Value
    }

    @objc(getLastModifiedMs:)
    public func getLastModifiedMs(_ targetPath: String) -> Double {
        guard let attrs = try? fileManager.attributesOfItem(atPath: targetPath),
              let date = attrs[.modificationDate] as? Date else {
            return 0
        }
        return date.timeIntervalSince1970 * 1000.0
    }
}
