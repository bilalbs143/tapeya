package com.tapbytapeya.app;

import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

import androidx.core.splashscreen.SplashScreen;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.facebook.FacebookSdk;
import com.facebook.appevents.AppEventsLogger;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;

import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        // Cap launchShowDuration is 0. OS splash is a solid brand page; hand off to
        // SplashBrandOverlay (full logo + tagline) after Bridge is up.
        AtomicBoolean keepSplash = new AtomicBoolean(true);
        SplashScreen splash = SplashScreen.installSplashScreen(this);
        splash.setKeepOnScreenCondition(keepSplash::get);
        splash.setOnExitAnimationListener(view -> view.remove());

        registerPlugin(TapeyaAppearancePlugin.class);
        registerPlugin(TapeyaBroadcastPlugin.class);
        registerPlugin(FacebookAnalyticsPlugin.class);
        registerPlugin(FilePickRecoveryPlugin.class);
        super.onCreate(savedInstanceState);

        FilePickRecoveryPlugin filePicks = filePicks();
        if (filePicks != null) filePicks.watchFileInputs();

        SplashBrandOverlay.show(this);
        keepSplash.set(false);

        keepNavigationBarHidden();

        FacebookSdk.setAdvertiserIDCollectionEnabled(true);
        FacebookSdk.setAutoLogAppEventsEnabled(true);
        FacebookSdk.setAutoInitEnabled(true);
        FacebookSdk.fullyInitialize();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        FilePickRecoveryPlugin filePicks = filePicks();
        if (filePicks != null) filePicks.onActivityResult(resultCode, data);
    }

    /** Null only when the WebView could not start. */
    private FilePickRecoveryPlugin filePicks() {
        PluginHandle handle = getBridge() == null ? null : getBridge().getPlugin("FilePickRecovery");
        return handle == null ? null : (FilePickRecoveryPlugin) handle.getInstance();
    }

    @Override
    public void onResume() {
        super.onResume();
        hideNavigationBar();
        AppEventsLogger.activateApp(getApplication());
    }

    /** Back from a dialog, the share sheet, a permission prompt or another app: Android may have restored the bar. */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideNavigationBar();
    }

    /**
     * The only owner of the OS navigation bar: hidden on every screen, so nothing in the web app has to manage it.
     * The status bar stays. A swipe from the bottom edge still peeks the bar; Android hides it again by itself.
     */
    private void keepNavigationBarHidden() {
        // Whatever brings the bar back (a plugin, the system), hide it again. Android insists on it while the
        // keyboard is open, then drops it. A peek is not reported here.
        // Relies on SystemBars `insetsHandling: disable`: otherwise Capacitor needs this same listener slot.
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
            if (insets.isVisible(WindowInsetsCompat.Type.navigationBars())) hideNavigationBar();
            return ViewCompat.onApplyWindowInsets(view, insets);
        });

        // Capacitor's SystemBars plugin has just queued "show all bars"; queue this behind it.
        new Handler(Looper.getMainLooper()).post(this::hideNavigationBar);
    }

    private void hideNavigationBar() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.navigationBars());
    }
}
