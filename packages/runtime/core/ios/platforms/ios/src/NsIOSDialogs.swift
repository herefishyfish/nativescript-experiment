//
//  NsIOSDialogs.swift
//  @ns-experiment/core-ios
//
//  Native modal dialogs backed by Apple UIKit.UIAlertController presented on
//  the top UIViewController on DispatchQueue.main.
//

import Foundation
#if canImport(UIKit)
import UIKit

@objc(NsIOSDialogs)
@objcMembers
public final class NsIOSDialogs: NSObject {
    public static let shared = NsIOSDialogs()

    public override init() {
        super.init()
    }

    private static func normalizedText(_ text: String?) -> String? {
        guard let text = text, !text.isEmpty else {
            return nil
        }
        return text
    }

    private static func dispatchOnMain(_ work: @escaping () -> Void) {
        if Thread.isMainThread {
            work()
        } else {
            DispatchQueue.main.async(execute: work)
        }
    }

    private static func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }

        let activeScene = scenes.first(where: { $0.activationState == .foregroundActive })
            ?? scenes.first(where: { $0.activationState == .foregroundInactive })
            ?? scenes.first

        guard let window = activeScene?.windows.first(where: { $0.isKeyWindow })
            ?? activeScene?.windows.first,
            var current = window.rootViewController
        else {
            return nil
        }

        while true {
            if let presented = current.presentedViewController, !presented.isBeingDismissed {
                current = presented
            } else if let nav = current as? UINavigationController,
                      let visible = nav.visibleViewController ?? nav.topViewController {
                current = visible
            } else if let tab = current as? UITabBarController,
                      let selected = tab.selectedViewController {
                current = selected
            } else {
                break
            }
        }
        return current
    }

    private static func configureTextField(
        _ textField: UITextField,
        inputType: String?,
        capitalizationType: String?
    ) {
        switch inputType?.lowercased() {
        case "password":
            textField.isSecureTextEntry = true
            textField.keyboardType = .default
        case "email":
            textField.keyboardType = .emailAddress
            textField.autocapitalizationType = .none
            textField.autocorrectionType = .no
        case "number":
            textField.keyboardType = .numberPad
        case "decimal":
            textField.keyboardType = .decimalPad
        case "phone":
            textField.keyboardType = .phonePad
        default:
            textField.keyboardType = .default
        }

        switch capitalizationType?.lowercased() {
        case "none":
            textField.autocapitalizationType = .none
        case "all":
            textField.autocapitalizationType = .allCharacters
        case "words":
            textField.autocapitalizationType = .words
        case "sentences":
            textField.autocapitalizationType = .sentences
        default:
            break
        }
    }

    @objc(showAlert:message:okButtonText:completion:)
    public func showAlert(
        _ title: String?,
        message: String?,
        okButtonText: String?,
        completion: @escaping () -> Void
    ) {
        Self.dispatchOnMain {
            guard let presenter = Self.topViewController() else {
                completion()
                return
            }

            var resolved = false
            let finish = {
                guard !resolved else { return }
                resolved = true
                completion()
            }

            let alert = UIAlertController(
                title: Self.normalizedText(title),
                message: Self.normalizedText(message),
                preferredStyle: .alert
            )
            let okTitle = Self.normalizedText(okButtonText) ?? "OK"
            alert.addAction(UIAlertAction(title: okTitle, style: .default) { _ in
                finish()
            })
            presenter.present(alert, animated: true, completion: nil)
        }
    }

    @objc(showConfirm:message:okButtonText:cancelButtonText:neutralButtonText:completion:)
    public func showConfirm(
        _ title: String?,
        message: String?,
        okButtonText: String?,
        cancelButtonText: String?,
        neutralButtonText: String?,
        completion: @escaping (Bool) -> Void
    ) {
        Self.dispatchOnMain {
            guard let presenter = Self.topViewController() else {
                completion(false)
                return
            }

            var resolved = false
            let finish = { (confirmed: Bool) in
                guard !resolved else { return }
                resolved = true
                completion(confirmed)
            }

            let alert = UIAlertController(
                title: Self.normalizedText(title),
                message: Self.normalizedText(message),
                preferredStyle: .alert
            )

            let cancelTitle = Self.normalizedText(cancelButtonText) ?? "Cancel"
            alert.addAction(UIAlertAction(title: cancelTitle, style: .cancel) { _ in
                finish(false)
            })

            if let neutralTitle = Self.normalizedText(neutralButtonText) {
                alert.addAction(UIAlertAction(title: neutralTitle, style: .default) { _ in
                    finish(false)
                })
            }

            let okTitle = Self.normalizedText(okButtonText) ?? "OK"
            alert.addAction(UIAlertAction(title: okTitle, style: .default) { _ in
                finish(true)
            })

            presenter.present(alert, animated: true, completion: nil)
        }
    }

    @objc(showPrompt:message:defaultText:okButtonText:cancelButtonText:inputType:capitalizationType:completion:)
    public func showPrompt(
        _ title: String?,
        message: String?,
        defaultText: String?,
        okButtonText: String?,
        cancelButtonText: String?,
        inputType: String?,
        capitalizationType: String?,
        completion: @escaping (Bool, String) -> Void
    ) {
        Self.dispatchOnMain {
            guard let presenter = Self.topViewController() else {
                completion(false, defaultText ?? "")
                return
            }

            var resolved = false
            let finish = { (confirmed: Bool, text: String) in
                guard !resolved else { return }
                resolved = true
                completion(confirmed, text)
            }

            let alert = UIAlertController(
                title: Self.normalizedText(title),
                message: Self.normalizedText(message),
                preferredStyle: .alert
            )
            alert.addTextField { textField in
                textField.text = defaultText ?? ""
                Self.configureTextField(
                    textField,
                    inputType: inputType,
                    capitalizationType: capitalizationType
                )
            }

            let cancelTitle = Self.normalizedText(cancelButtonText) ?? "Cancel"
            alert.addAction(UIAlertAction(title: cancelTitle, style: .cancel) { [weak alert] _ in
                finish(false, alert?.textFields?.first?.text ?? defaultText ?? "")
            })

            let okTitle = Self.normalizedText(okButtonText) ?? "OK"
            alert.addAction(UIAlertAction(title: okTitle, style: .default) { [weak alert] _ in
                finish(true, alert?.textFields?.first?.text ?? "")
            })

            presenter.present(alert, animated: true, completion: nil)
        }
    }

    @objc(showLogin:message:userNameHint:passwordHint:userName:password:okButtonText:cancelButtonText:completion:)
    public func showLogin(
        _ title: String?,
        message: String?,
        userNameHint: String?,
        passwordHint: String?,
        userName: String?,
        password: String?,
        okButtonText: String?,
        cancelButtonText: String?,
        completion: @escaping (Bool, String, String) -> Void
    ) {
        Self.dispatchOnMain {
            guard let presenter = Self.topViewController() else {
                completion(false, userName ?? "", password ?? "")
                return
            }

            var resolved = false
            let finish = { (confirmed: Bool, user: String, pass: String) in
                guard !resolved else { return }
                resolved = true
                completion(confirmed, user, pass)
            }

            let alert = UIAlertController(
                title: Self.normalizedText(title) ?? "Login",
                message: Self.normalizedText(message),
                preferredStyle: .alert
            )

            alert.addTextField { textField in
                textField.placeholder = userNameHint
                textField.text = userName ?? ""
                textField.autocapitalizationType = .none
                textField.autocorrectionType = .no
            }
            alert.addTextField { textField in
                textField.placeholder = passwordHint
                textField.text = password ?? ""
                textField.isSecureTextEntry = true
            }

            let cancelTitle = Self.normalizedText(cancelButtonText) ?? "Cancel"
            alert.addAction(UIAlertAction(title: cancelTitle, style: .cancel) { [weak alert] _ in
                let fields = alert?.textFields ?? []
                let user = fields.count > 0 ? (fields[0].text ?? "") : (userName ?? "")
                let pass = fields.count > 1 ? (fields[1].text ?? "") : (password ?? "")
                finish(false, user, pass)
            })

            let okTitle = Self.normalizedText(okButtonText) ?? "OK"
            alert.addAction(UIAlertAction(title: okTitle, style: .default) { [weak alert] _ in
                let fields = alert?.textFields ?? []
                let user = fields.count > 0 ? (fields[0].text ?? "") : ""
                let pass = fields.count > 1 ? (fields[1].text ?? "") : ""
                finish(true, user, pass)
            })

            presenter.present(alert, animated: true, completion: nil)
        }
    }

    @objc(showAction:message:cancelButtonText:actions:destructiveIndexes:completion:)
    public func showAction(
        _ title: String?,
        message: String?,
        cancelButtonText: String?,
        actions: [String],
        destructiveIndexes: [NSNumber]?,
        completion: @escaping (String) -> Void
    ) {
        Self.dispatchOnMain {
            let cancelFallback = Self.normalizedText(cancelButtonText) ?? "Cancel"
            guard let presenter = Self.topViewController() else {
                completion(cancelFallback)
                return
            }

            var resolved = false
            let finish = { (selected: String) in
                guard !resolved else { return }
                resolved = true
                completion(selected)
            }

            let sheet = UIAlertController(
                title: Self.normalizedText(title),
                message: Self.normalizedText(message),
                preferredStyle: .actionSheet
            )

            let destructiveSet = Set((destructiveIndexes ?? []).map { $0.intValue })
            for (index, actionTitle) in actions.enumerated() {
                let style: UIAlertAction.Style = destructiveSet.contains(index) ? .destructive : .default
                sheet.addAction(UIAlertAction(title: actionTitle, style: style) { _ in
                    finish(actionTitle)
                })
            }

            if let cancelTitle = Self.normalizedText(cancelButtonText) {
                sheet.addAction(UIAlertAction(title: cancelTitle, style: .cancel) { _ in
                    finish(cancelTitle)
                })
            }

            if let popover = sheet.popoverPresentationController {
                popover.sourceView = presenter.view
                popover.sourceRect = CGRect(
                    x: presenter.view.bounds.midX,
                    y: presenter.view.bounds.midY,
                    width: 0,
                    height: 0
                )
                popover.permittedArrowDirections = []
            }

            presenter.present(sheet, animated: true, completion: nil)
        }
    }
}
#endif
