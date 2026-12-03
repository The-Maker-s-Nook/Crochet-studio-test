package ca.themakersnook.app;

// Opens the Square Point of Sale app for a card payment and hands the result back to the web app.
// A web page uses an intent: link for this, but an app's built-in browser can't follow those links,
// so the Android app asks Square directly (the same way Square's own Android SDK does).
// Square only accepts requests from apps registered in the Square Developer Dashboard
// (package name ca.themakersnook.app + the app's signing fingerprints).

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

@CapacitorPlugin(name = "SquarePos")
public class SquarePosPlugin extends Plugin {
    private static final String NS = "com.squareup.pos.";
    private static final String SQUARE = "com.squareup";

    @PluginMethod
    public void installed(PluginCall call) {
        JSObject r = new JSObject();
        r.put("installed", isInstalled());
        call.resolve(r);
    }

    private boolean isInstalled() {
        try {
            getContext().getPackageManager().getPackageInfo(SQUARE, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    @PluginMethod
    public void charge(PluginCall call) {
        if (!isInstalled()) {
            JSObject r = new JSObject();
            r.put("installed", false);
            call.resolve(r);
            return;
        }
        Integer amount = call.getInt("amount");
        String clientId = call.getString("clientId", "");
        if (amount == null || amount <= 0 || clientId.isEmpty()) {
            call.reject("Missing amount or client ID");
            return;
        }
        Intent i = new Intent(NS + "action.CHARGE");
        i.setPackage(SQUARE);
        i.putExtra(NS + "CLIENT_ID", clientId);
        i.putExtra(NS + "API_VERSION", "v2.1");
        i.putExtra(NS + "SDK_VERSION", "point-of-sale-sdk-2.1-makersnook");
        i.putExtra(NS + "TOTAL_AMOUNT", amount.intValue());
        i.putExtra(NS + "CURRENCY_CODE", call.getString("currency", "CAD"));
        String note = call.getString("note", "");
        if (!note.isEmpty()) i.putExtra(NS + "NOTE", note);
        i.putExtra(NS + "REQUEST_METADATA", call.getString("ref", ""));
        ArrayList<String> tenders = new ArrayList<>();
        JSArray t = call.getArray("tenders");
        if (t != null) {
            for (int k = 0; k < t.length(); k++) {
                String s = t.optString(k, "");
                if (s.startsWith(NS + "TENDER_")) tenders.add(s);
            }
        }
        if (tenders.isEmpty()) tenders.add(NS + "TENDER_CARD");
        i.putExtra(NS + "TENDER_TYPES", tenders);
        // Come back to The Makers Nook on its own a few seconds after "Payment complete" (Square's shortest allowed wait),
        // like the website version's auto_return. Without it Square stays on its done screen.
        i.putExtra(NS + "AUTO_RETURN_TIMEOUT_MS", 3200L);
        try {
            startActivityForResult(call, i, "squareResult");
        } catch (ActivityNotFoundException e) {
            JSObject r = new JSObject();
            r.put("installed", false);
            call.resolve(r);
        }
    }

    @ActivityCallback
    private void squareResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        r.put("installed", true);
        r.put("ok", result.getResultCode() == Activity.RESULT_OK);
        Intent d = result.getData();
        Bundle b = d != null ? d.getExtras() : null;
        if (b != null) {
            for (String k : b.keySet()) {
                if (!k.startsWith(NS)) continue;
                Object v = b.get(k);
                if (v != null) r.put(k.substring(NS.length()), String.valueOf(v));
            }
        }
        call.resolve(r);
    }
}
