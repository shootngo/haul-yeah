package com.shootngo.haulyeah;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HaulYeahNativePlugin.class);
        registerPlugin(HaulYeahGoogleAuthPlugin.class);
        registerPlugin(HaulYeahSpeechPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
