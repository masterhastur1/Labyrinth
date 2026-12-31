package io.github.masterhastur1.descent;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

// Lets the game close the app ("Exit Descent" in the game menu). The game saves before it calls this.
@CapacitorPlugin(name = "DescentApp")
public class DescentApp extends Plugin {

    @PluginMethod
    public void exit(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().finishAndRemoveTask());
    }
}
