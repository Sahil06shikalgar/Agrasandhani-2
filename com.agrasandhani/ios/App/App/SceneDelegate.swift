import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate, UIScrollViewDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let existingWindow = self.window {
            (UIApplication.shared.delegate as? AppDelegate)?.window = existingWindow
        } else if let windowScene = scene as? UIWindowScene {
            let newWindow = UIWindow(windowScene: windowScene)
            let storyboard = UIStoryboard(name: "Main", bundle: nil)
            newWindow.rootViewController = storyboard.instantiateInitialViewController()
            newWindow.makeKeyAndVisible()
            self.window = newWindow
            (UIApplication.shared.delegate as? AppDelegate)?.window = newWindow
            configureWebViewForApplePencil(in: newWindow)
        }

        for urlContext in connectionOptions.urlContexts {
            handleIncomingURL(urlContext.url)
        }

        if let userActivity = connectionOptions.userActivities.first {
            _ = ApplicationDelegateProxy.shared.application(
                UIApplication.shared,
                continue: userActivity,
                restorationHandler: { _ in }
            )
        }
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        if let window = self.window {
            (UIApplication.shared.delegate as? AppDelegate)?.window = window
            configureWebViewForApplePencil(in: window)
        }
    }

    private func configureWebViewForApplePencil(in window: UIWindow) {
        let applySettings: () -> Void = { [weak self] in
            guard let bridgeVC = window.rootViewController as? CAPBridgeViewController,
                  let webView = bridgeVC.webView else { return }
            webView.scrollView.isScrollEnabled = false
            webView.scrollView.bounces = false
            webView.scrollView.bouncesZoom = false
            webView.scrollView.minimumZoomScale = 1.0
            webView.scrollView.maximumZoomScale = 1.0
            webView.scrollView.zoomScale = 1.0
            webView.scrollView.pinchGestureRecognizer?.isEnabled = false
            webView.scrollView.panGestureRecognizer.isEnabled = false
            webView.scrollView.delaysContentTouches = false
            webView.scrollView.canCancelContentTouches = true
            webView.scrollView.delegate = self
            webView.allowsLinkPreview = false
            webView.allowsBackForwardNavigationGestures = false
        }
        applySettings()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35, execute: applySettings)
    }

    func viewForZooming(in scrollView: UIScrollView) -> UIView? {
        return nil
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            handleIncomingURL(context.url)
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        _ = ApplicationDelegateProxy.shared.application(
            UIApplication.shared,
            continue: userActivity,
            restorationHandler: { _ in }
        )
    }

    private func handleIncomingURL(_ url: URL) {
        _ = ApplicationDelegateProxy.shared.application(
            UIApplication.shared,
            open: url,
            options: [:]
        )

        guard url.isFileURL else { return }
        let didAccess = url.startAccessingSecurityScopedResource()
        defer {
            if didAccess { url.stopAccessingSecurityScopedResource() }
        }
        guard let data = try? Data(contentsOf: url) else { return }
        let fileName = url.lastPathComponent
        let base64 = data.base64EncodedString()

        DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { [weak self] in
            guard let bridgeVC = self?.window?.rootViewController as? CAPBridgeViewController,
                  let webView = bridgeVC.webView else { return }
            let escapedName = fileName
                .replacingOccurrences(of: "\\", with: "\\\\")
                .replacingOccurrences(of: "\"", with: "\\\"")
            let js = "window.dispatchEvent(new CustomEvent('agrasandhani:external-file-open', { detail: { name: \"\(escapedName)\", base64: \"\(base64)\" } }));"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }
}
