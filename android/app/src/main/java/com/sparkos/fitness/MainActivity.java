package com.sparkos.fitness;

import android.graphics.Color;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // A WebView paints white until the page's first frame. Transparent, it
        // shows the themed window background instead (app_background, dark in
        // dark mode), so launch does not flash white.
        getBridge().getWebView().setBackgroundColor(Color.TRANSPARENT);
    }
}
