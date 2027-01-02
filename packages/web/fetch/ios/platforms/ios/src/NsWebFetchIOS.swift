import Foundation

@objc(NsWebFetchRedirectPolicy)
public enum NsWebFetchRedirectPolicy: Int {
  case follow = 0
  case manual = 1
  case error = 2
}

private final class NsFetchSessionDelegate: NSObject, URLSessionTaskDelegate, URLSessionWebSocketDelegate {
  private let lock = NSLock()
  private var redirectPolicies: [Int: NsWebFetchRedirectPolicy] = [:]
  private var redirectedTasks: Set<Int> = []
  private var wsOpenHandlers: [Int: (String) -> Void] = [:]
  private var wsCloseHandlers: [Int: (Int, String, Bool) -> Void] = [:]

  func setRedirectPolicy(_ policy: NsWebFetchRedirectPolicy, for taskId: Int) {
    lock.lock()
    redirectPolicies[taskId] = policy
    lock.unlock()
  }

  func consumeRedirectedFlag(for taskId: Int) -> Bool {
    lock.lock()
    defer { lock.unlock() }
    redirectPolicies.removeValue(forKey: taskId)
    return redirectedTasks.remove(taskId) != nil
  }

  func registerWebSocket(
    taskId: Int,
    onOpen: @escaping (String) -> Void,
    onClose: @escaping (Int, String, Bool) -> Void
  ) {
    lock.lock()
    wsOpenHandlers[taskId] = onOpen
    wsCloseHandlers[taskId] = onClose
    lock.unlock()
  }

  func clearWebSocket(taskId: Int) {
    lock.lock()
    wsOpenHandlers.removeValue(forKey: taskId)
    wsCloseHandlers.removeValue(forKey: taskId)
    lock.unlock()
  }

  func urlSession(
    _ session: URLSession,
    task: URLSessionTask,
    willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest,
    completionHandler: @escaping (URLRequest?) -> Void
  ) {
    lock.lock()
    let policy = redirectPolicies[task.taskIdentifier] ?? .follow
    if policy == .follow {
      redirectedTasks.insert(task.taskIdentifier)
    }
    lock.unlock()

    switch policy {
    case .follow:
      completionHandler(request)
    case .manual:
      completionHandler(nil)
    case .error:
      task.cancel()
      completionHandler(nil)
    }
  }

  func urlSession(
    _ session: URLSession,
    webSocketTask: URLSessionWebSocketTask,
    didOpenWithProtocol protocolName: String?
  ) {
    lock.lock()
    let handler = wsOpenHandlers[webSocketTask.taskIdentifier]
    lock.unlock()
    handler?(protocolName ?? "")
  }

  func urlSession(
    _ session: URLSession,
    webSocketTask: URLSessionWebSocketTask,
    didCloseWith closeCode: URLSessionWebSocketTask.CloseCode,
    reason: Data?
  ) {
    lock.lock()
    let handler = wsCloseHandlers.removeValue(forKey: webSocketTask.taskIdentifier)
    wsOpenHandlers.removeValue(forKey: webSocketTask.taskIdentifier)
    lock.unlock()
    let reasonText = reason.flatMap { String(data: $0, encoding: .utf8) } ?? ""
    handler?(closeCode.rawValue, reasonText, true)
  }
}

@objc(NsWebFetchIOS)
public final class NsWebFetchIOS: NSObject {
  @objc public static let shared = NsWebFetchIOS()

  private let delegate: NsFetchSessionDelegate
  private let session: URLSession
  private let lock = NSLock()
  private var activeRequests: [Int: URLSessionDataTask] = [:]
  private var activeSockets: [Int: URLSessionWebSocketTask] = [:]
  private var nextSocketId = 1

  public override init() {
    let del = NsFetchSessionDelegate()
    let config = URLSessionConfiguration.default
    config.waitsForConnectivity = false
    self.delegate = del
    self.session = URLSession(configuration: config, delegate: del, delegateQueue: nil)
    super.init()
  }

  @objc public func sendRequest(
    requestId: Int,
    urlString: String,
    method: String,
    headers: [[String]],
    body: Data?,
    redirectPolicy: NsWebFetchRedirectPolicy,
    completion: @escaping (Int, String, [[String]], Data?, String, Bool, Error?) -> Void
  ) {
    guard let url = URL(string: urlString) else {
      let err = NSError(
        domain: "NsWebFetchIOS",
        code: -1,
        userInfo: [NSLocalizedDescriptionKey: "Invalid URL: \(urlString)"]
      )
      completion(0, "", [], nil, urlString, false, err)
      return
    }

    var request = URLRequest(url: url)
    request.httpMethod = method
    request.httpBody = body
    for pair in headers where pair.count == 2 {
      request.addValue(pair[1], forHTTPHeaderField: pair[0])
    }

    var taskRef: URLSessionDataTask?
    let task = session.dataTask(with: request) { [weak self] data, response, error in
      guard let self else { return }
      self.lock.lock()
      self.activeRequests.removeValue(forKey: requestId)
      self.lock.unlock()

      let taskId = taskRef?.taskIdentifier ?? -1
      let redirected = self.delegate.consumeRedirectedFlag(for: taskId)

      if let error {
        completion(0, "", [], nil, urlString, redirected, error)
        return
      }

      guard let httpResponse = response as? HTTPURLResponse else {
        let err = NSError(
          domain: "NsWebFetchIOS",
          code: -2,
          userInfo: [NSLocalizedDescriptionKey: "Non-HTTP response received"]
        )
        completion(0, "", [], nil, urlString, redirected, err)
        return
      }

      var responseHeaders: [[String]] = []
      for (key, value) in httpResponse.allHeaderFields {
        responseHeaders.append([String(describing: key).lowercased(), String(describing: value)])
      }

      let statusText = HTTPURLResponse.localizedString(forStatusCode: httpResponse.statusCode)
      let finalUrl = httpResponse.url?.absoluteString ?? urlString
      completion(
        httpResponse.statusCode,
        statusText,
        responseHeaders,
        data,
        finalUrl,
        redirected,
        nil
      )
    }

    taskRef = task
    delegate.setRedirectPolicy(redirectPolicy, for: task.taskIdentifier)
    lock.lock()
    activeRequests[requestId] = task
    lock.unlock()
    task.resume()
  }

  @objc public func cancelRequest(requestId: Int) {
    lock.lock()
    let task = activeRequests.removeValue(forKey: requestId)
    lock.unlock()
    task?.cancel()
  }

  @objc public func openWebSocket(
    urlString: String,
    protocols: [String],
    onOpen: @escaping (String) -> Void,
    onTextMessage: @escaping (String) -> Void,
    onBinaryMessage: @escaping (Data) -> Void,
    onError: @escaping (String) -> Void,
    onClose: @escaping (Int, String, Bool) -> Void
  ) -> Int {
    guard let url = URL(string: urlString) else {
      onError("Invalid WebSocket URL: \(urlString)")
      return -1
    }

    let wsTask: URLSessionWebSocketTask
    if protocols.isEmpty {
      wsTask = session.webSocketTask(with: url)
    } else {
      wsTask = session.webSocketTask(with: url, protocols: protocols)
    }

    lock.lock()
    let socketId = nextSocketId
    nextSocketId += 1
    activeSockets[socketId] = wsTask
    lock.unlock()

    delegate.registerWebSocket(taskId: wsTask.taskIdentifier, onOpen: onOpen) { [weak self] code, reason, clean in
      self?.lock.lock()
      self?.activeSockets.removeValue(forKey: socketId)
      self?.lock.unlock()
      onClose(code, reason, clean)
    }

    wsTask.resume()
    receiveNextWebSocketMessage(
      socketId: socketId,
      task: wsTask,
      onTextMessage: onTextMessage,
      onBinaryMessage: onBinaryMessage,
      onError: onError,
      onClose: onClose
    )
    return socketId
  }

  @objc public func sendWebSocketText(socketId: Int, text: String, onError: @escaping (String) -> Void) {
    lock.lock()
    let task = activeSockets[socketId]
    lock.unlock()
    guard let task else { return }
    task.send(.string(text)) { error in
      if let error {
        onError(error.localizedDescription)
      }
    }
  }

  @objc public func sendWebSocketBinary(socketId: Int, data: Data, onError: @escaping (String) -> Void) {
    lock.lock()
    let task = activeSockets[socketId]
    lock.unlock()
    guard let task else { return }
    task.send(.data(data)) { error in
      if let error {
        onError(error.localizedDescription)
      }
    }
  }

  @objc public func closeWebSocket(socketId: Int, code: Int, reason: String?) {
    lock.lock()
    let task = activeSockets.removeValue(forKey: socketId)
    lock.unlock()
    guard let task else { return }
    let closeCode = URLSessionWebSocketTask.CloseCode(rawValue: code) ?? .normalClosure
    let reasonData = reason?.data(using: .utf8)
    task.cancel(with: closeCode, reason: reasonData)
    delegate.clearWebSocket(taskId: task.taskIdentifier)
  }

  private func receiveNextWebSocketMessage(
    socketId: Int,
    task: URLSessionWebSocketTask,
    onTextMessage: @escaping (String) -> Void,
    onBinaryMessage: @escaping (Data) -> Void,
    onError: @escaping (String) -> Void,
    onClose: @escaping (Int, String, Bool) -> Void
  ) {
    task.receive { [weak self] result in
      guard let self else { return }
      switch result {
      case .success(let message):
        switch message {
        case .string(let text):
          onTextMessage(text)
        case .data(let data):
          onBinaryMessage(data)
        @unknown default:
          break
        }
        self.receiveNextWebSocketMessage(
          socketId: socketId,
          task: task,
          onTextMessage: onTextMessage,
          onBinaryMessage: onBinaryMessage,
          onError: onError,
          onClose: onClose
        )
      case .failure(let error):
        self.lock.lock()
        let stillTracked = self.activeSockets.removeValue(forKey: socketId) != nil
        self.lock.unlock()
        if stillTracked {
          self.delegate.clearWebSocket(taskId: task.taskIdentifier)
          onError(error.localizedDescription)
          onClose(1006, error.localizedDescription, false)
        }
      }
    }
  }
}
