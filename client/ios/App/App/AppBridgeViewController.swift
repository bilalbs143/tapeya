import UIKit
import Capacitor

/**
 * Capacitor no longer auto-discovers local App-target plugins.
 * Register local plugins here so JS `registerPlugin(...)` works.
 *
 * WebView transparency for camera underlay is toggled by the plugin while previewing —
 * do not set it globally here.
 */
class AppBridgeViewController: CAPBridgeViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        PickedFileCopies.deleteOld()
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(TapeyaAppearancePlugin())
        bridge?.registerPluginInstance(TapeyaBroadcastPlugin())
        bridge?.registerPluginInstance(YoutubeStreamOverlayPlugin())
        bridge?.registerPluginInstance(FacebookAnalyticsPlugin())
        // Native iOS edge-swipe back. WKWebView records SPA navigations
        // (history.pushState), so this steps back through React Router screens.
        // TapeyaBroadcastPlugin turns it off while the camera preview is live.
        webView?.allowsBackForwardNavigationGestures = true
        // Cap may insert its splash above the WebView — keep brand overlay on top.
        SplashBrandOverlay.bringToFront()
    }
}

/**
 * The iOS side of every file pick (docs/FILE_UPLOADS.md). WebKit answers `<input type="file">` well by itself: it
 * offers the library, camera and files, and gives the page a private copy of each pick, as JPEG where the page asks
 * for it. It never deletes those copies though, so every picked video would stay on the phone until iOS cleans up.
 */
enum PickedFileCopies {
    /// When the app starts: the page that used them is gone. Not later, an upload may be reading one.
    static func deleteOld(in folder: URL = FileManager.default.temporaryDirectory) {
        let files = FileManager.default
        let old = ((try? files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [])
            .filter { $0.lastPathComponent.hasPrefix("WKFileUploadPanel") }
        DispatchQueue.global(qos: .utility).async {
            old.forEach { try? files.removeItem(at: $0) }
        }
    }
}
