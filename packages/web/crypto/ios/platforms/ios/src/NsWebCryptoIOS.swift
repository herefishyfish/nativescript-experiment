import CommonCrypto
import CryptoKit
import Foundation
import Security

public enum NsWebCryptoError: Error, LocalizedError {
  case entropyFailed(OSStatus)
  case invalidArgument(String)
  case unsupportedAlgorithm(String)
  case authenticationFailed
  case keyDerivationFailed(Int32)

  public var errorDescription: String? {
    switch self {
    case .entropyFailed(let status):
      return "SecRandomCopyBytes failed with OSStatus \(status)"
    case .invalidArgument(let msg):
      return msg
    case .unsupportedAlgorithm(let name):
      return "Unsupported WebCrypto algorithm on iOS: \(name)"
    case .authenticationFailed:
      return "AES-GCM authentication tag verification failed"
    case .keyDerivationFailed(let status):
      return "CCKeyDerivationPBKDF failed with status \(status)"
    }
  }
}

public enum NsWebCryptoHashAlgorithm: String {
  case sha256 = "SHA-256"
  case sha384 = "SHA-384"
  case sha512 = "SHA-512"

  var ccPseudoRandomAlgorithm: CCPseudoRandomAlgorithm {
    switch self {
    case .sha256: return CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256)
    case .sha384: return CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA384)
    case .sha512: return CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA512)
    }
  }
}

@objc(NsWebCryptoIOS)
public final class NsWebCryptoIOS: NSObject {
  @objc public static let shared = NsWebCryptoIOS()

  public static let maxRandomBytes = 65_536

  public func randomBytes(length: Int) throws -> Data {
    guard length >= 0 && length <= Self.maxRandomBytes else {
      throw NsWebCryptoError.invalidArgument("randomBytes length out of range: \(length)")
    }
    if length == 0 {
      return Data()
    }
    var buffer = Data(count: length)
    let status = buffer.withUnsafeMutableBytes { rawPtr -> OSStatus in
      guard let base = rawPtr.baseAddress else { return errSecParam }
      return SecRandomCopyBytes(kSecRandomDefault, length, base)
    }
    guard status == errSecSuccess else {
      throw NsWebCryptoError.entropyFailed(status)
    }
    return buffer
  }

  public func digest(algorithm: NsWebCryptoHashAlgorithm, data: Data) -> Data {
    switch algorithm {
    case .sha256:
      return Data(SHA256.hash(data: data))
    case .sha384:
      return Data(SHA384.hash(data: data))
    case .sha512:
      return Data(SHA512.hash(data: data))
    }
  }

  public func hmac(algorithm: NsWebCryptoHashAlgorithm, key: Data, data: Data) -> Data {
    let symmetricKey = SymmetricKey(data: key)
    switch algorithm {
    case .sha256:
      return Data(HMAC<SHA256>.authenticationCode(for: data, using: symmetricKey))
    case .sha384:
      return Data(HMAC<SHA384>.authenticationCode(for: data, using: symmetricKey))
    case .sha512:
      return Data(HMAC<SHA512>.authenticationCode(for: data, using: symmetricKey))
    }
  }

  public func hmacVerify(
    algorithm: NsWebCryptoHashAlgorithm,
    key: Data,
    signature: Data,
    data: Data
  ) -> Bool {
    let symmetricKey = SymmetricKey(data: key)
    switch algorithm {
    case .sha256:
      return HMAC<SHA256>.isValidAuthenticationCode(signature, authenticating: data, using: symmetricKey)
    case .sha384:
      return HMAC<SHA384>.isValidAuthenticationCode(signature, authenticating: data, using: symmetricKey)
    case .sha512:
      return HMAC<SHA512>.isValidAuthenticationCode(signature, authenticating: data, using: symmetricKey)
    }
  }

  public func aesGcmEncrypt(
    key: Data,
    iv: Data,
    aad: Data,
    tagLengthBytes: Int,
    plaintext: Data
  ) throws -> Data {
    guard key.count == 16 || key.count == 24 || key.count == 32 else {
      throw NsWebCryptoError.invalidArgument("AES-GCM key must be 16, 24, or 32 bytes")
    }
    guard tagLengthBytes == 16 else {
      throw NsWebCryptoError.invalidArgument("CryptoKit AES.GCM requires a 16-byte authentication tag")
    }
    let symmetricKey = SymmetricKey(data: key)
    let nonce = try AES.GCM.Nonce(data: iv)
    let sealed: AES.GCM.SealedBox
    if aad.isEmpty {
      sealed = try AES.GCM.seal(plaintext, using: symmetricKey, nonce: nonce)
    } else {
      sealed = try AES.GCM.seal(plaintext, using: symmetricKey, nonce: nonce, authenticating: aad)
    }
    var combined = Data(capacity: sealed.ciphertext.count + sealed.tag.count)
    combined.append(sealed.ciphertext)
    combined.append(sealed.tag)
    return combined
  }

  public func aesGcmDecrypt(
    key: Data,
    iv: Data,
    aad: Data,
    tagLengthBytes: Int,
    ciphertextWithTag: Data
  ) throws -> Data {
    guard key.count == 16 || key.count == 24 || key.count == 32 else {
      throw NsWebCryptoError.invalidArgument("AES-GCM key must be 16, 24, or 32 bytes")
    }
    guard tagLengthBytes == 16 && ciphertextWithTag.count >= tagLengthBytes else {
      throw NsWebCryptoError.authenticationFailed
    }
    let splitIdx = ciphertextWithTag.count - tagLengthBytes
    let ciphertext = ciphertextWithTag.prefix(splitIdx)
    let tag = ciphertextWithTag.suffix(tagLengthBytes)

    let symmetricKey = SymmetricKey(data: key)
    let nonce = try AES.GCM.Nonce(data: iv)
    do {
      let box = try AES.GCM.SealedBox(nonce: nonce, ciphertext: ciphertext, tag: tag)
      if aad.isEmpty {
        return try AES.GCM.open(box, using: symmetricKey)
      }
      return try AES.GCM.open(box, using: symmetricKey, authenticating: aad)
    } catch {
      throw NsWebCryptoError.authenticationFailed
    }
  }

  public func pbkdf2(
    algorithm: NsWebCryptoHashAlgorithm,
    password: Data,
    salt: Data,
    iterations: UInt32,
    lengthBytes: Int
  ) throws -> Data {
    guard iterations >= 1 && lengthBytes >= 0 else {
      throw NsWebCryptoError.invalidArgument("Invalid PBKDF2 parameters")
    }
    if lengthBytes == 0 {
      return Data()
    }
    var derived = Data(count: lengthBytes)
    let status: Int32 = derived.withUnsafeMutableBytes { outPtr in
      password.withUnsafeBytes { pwPtr in
        salt.withUnsafeBytes { saltPtr in
          let pwBase = pwPtr.bindMemory(to: Int8.self).baseAddress
          let saltBase = saltPtr.bindMemory(to: UInt8.self).baseAddress
          let outBase = outPtr.bindMemory(to: UInt8.self).baseAddress
          return CCKeyDerivationPBKDF(
            CCPBKDFAlgorithm(kCCPBKDF2),
            pwBase,
            password.count,
            saltBase,
            salt.count,
            algorithm.ccPseudoRandomAlgorithm,
            iterations,
            outBase,
            lengthBytes
          )
        }
      }
    }
    guard status == kCCSuccess else {
      throw NsWebCryptoError.keyDerivationFailed(status)
    }
    return derived
  }

  public func hkdf(
    algorithm: NsWebCryptoHashAlgorithm,
    ikm: Data,
    salt: Data,
    info: Data,
    lengthBytes: Int
  ) -> Data {
    if lengthBytes <= 0 {
      return Data()
    }
    let keyMaterial = SymmetricKey(data: ikm)
    let derivedKey: SymmetricKey
    switch algorithm {
    case .sha256:
      derivedKey = HKDF<SHA256>.deriveKey(
        inputKeyMaterial: keyMaterial,
        salt: salt,
        info: info,
        outputByteCount: lengthBytes
      )
    case .sha384:
      derivedKey = HKDF<SHA384>.deriveKey(
        inputKeyMaterial: keyMaterial,
        salt: salt,
        info: info,
        outputByteCount: lengthBytes
      )
    case .sha512:
      derivedKey = HKDF<SHA512>.deriveKey(
        inputKeyMaterial: keyMaterial,
        salt: salt,
        info: info,
        outputByteCount: lengthBytes
      )
    }
    return derivedKey.withUnsafeBytes { Data($0) }
  }
}

@_cdecl("ns_ios_crypto_random_bytes")
public func ns_ios_crypto_random_bytes(_ outPtr: UnsafeMutablePointer<UInt8>?, _ len: Int) -> Int32 {
  guard len >= 0 else { return -1 }
  if len == 0 { return 0 }
  guard let outPtr = outPtr else { return -1 }
  let status = SecRandomCopyBytes(kSecRandomDefault, len, outPtr)
  return status == errSecSuccess ? 0 : -5
}
