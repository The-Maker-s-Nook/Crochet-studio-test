Square Mobile Payments SDK add-on for the iPhone app. Swift source of @capawesome/capacitor-square-mobile-payments 0.2.0
(MIT, see LICENSE). .github/workflows/ios.yml adds it as a local pod, lists SquareMobilePaymentsPlugin in the app's
plugin list, adds the Info.plist keys (SquareApplicationID, Bluetooth, location, microphone), starts the SDK in
AppDelegate, and adds Square's "setup" run script as the last build phase. The web app reaches it as
Capacitor.Plugins.SquareMobilePayments (js/square-pay.js), the same as on Android.
