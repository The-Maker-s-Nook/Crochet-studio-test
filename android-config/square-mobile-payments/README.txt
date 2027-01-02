Square Mobile Payments SDK add-on for the Android app (Square Reader tap/chip and Tap to Pay on Android, inside the app).

This is the Android (Java) source of the open-source Capacitor plugin @capawesome/capacitor-square-mobile-payments
(MIT licence, copyright Robin Genz, see LICENSE), version 0.2.0, copied here because that npm package needs
Capacitor 8 or newer and this app is on Capacitor 7. The Java code only uses Capacitor APIs that Capacitor 7 has.

The Android workflow copies the io/ folder into the app, registers the plugin, adds Square's Maven repository and the
com.squareup.sdk:mobile-payments-sdk dependency, the permissions, and a MainApplication that starts the SDK with
the Square Application ID. The web app reaches it as Capacitor.Plugins.SquareMobilePayments (see js/square-pay.js).
