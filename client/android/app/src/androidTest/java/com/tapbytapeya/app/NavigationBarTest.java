package com.tapbytapeya.app;

import static org.junit.Assert.assertEquals;

import android.os.SystemClock;
import android.view.Window;
import android.widget.EditText;
import android.widget.FrameLayout;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.lifecycle.Lifecycle;
import androidx.test.ext.junit.rules.ActivityScenarioRule;
import androidx.test.ext.junit.runners.AndroidJUnit4;

import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.atomic.AtomicBoolean;

/** The OS navigation bar stays hidden whatever shows it. Use an emulator: Gradle uninstalls the app afterwards. */
@RunWith(AndroidJUnit4.class)
public class NavigationBarTest {
    private static final int NAV = WindowInsetsCompat.Type.navigationBars();
    private static final int IME = WindowInsetsCompat.Type.ime();

    @Rule
    public ActivityScenarioRule<MainActivity> app = new ActivityScenarioRule<>(MainActivity.class);

    @Before
    public void hiddenAfterLaunch() {
        await(NAV, false);
    }

    @Test
    public void hidesAgainAfterSomethingShowsIt() {
        for (int i = 0; i < 5; i++) {
            show(NAV);
            SystemClock.sleep(300);
            await(NAV, false);
        }
        await(WindowInsetsCompat.Type.statusBars(), true);
    }

    @Test
    public void hiddenAfterResume() {
        app.getScenario().moveToState(Lifecycle.State.CREATED);
        app.getScenario().moveToState(Lifecycle.State.RESUMED);
        await(NAV, false);
    }

    @Test
    public void hiddenAfterTheKeyboardCloses() {
        app.getScenario().onActivity(activity -> {
            EditText field = new EditText(activity);
            activity.addContentView(field, new FrameLayout.LayoutParams(400, 200));
            field.requestFocus();
        });
        show(IME);
        await(IME, true);
        show(NAV);
        app.getScenario().onActivity(activity -> {
            Window window = activity.getWindow();
            WindowCompat.getInsetsController(window, window.getDecorView()).hide(IME);
        });
        await(IME, false);
        await(NAV, false);
    }

    private void show(int type) {
        app.getScenario().onActivity(activity -> {
            Window window = activity.getWindow();
            WindowCompat.getInsetsController(window, window.getDecorView()).show(type);
        });
    }

    private void await(int type, boolean expected) {
        AtomicBoolean visible = new AtomicBoolean(!expected);
        long deadline = SystemClock.uptimeMillis() + 5000;
        while (visible.get() != expected && SystemClock.uptimeMillis() < deadline) {
            SystemClock.sleep(50);
            app.getScenario().onActivity(activity -> {
                WindowInsetsCompat insets = ViewCompat.getRootWindowInsets(activity.getWindow().getDecorView());
                if (insets != null) visible.set(insets.isVisible(type));
            });
        }
        assertEquals("bar visible", expected, visible.get());
    }
}
