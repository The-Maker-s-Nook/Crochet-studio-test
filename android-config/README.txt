debug.keystore: the TEST signing key for Android test builds (APK), so each new test build installs over the previous one.
It is not secret and must never be used for Google Play. The real Play Store signing key is created separately and kept private.

Google Play (Nov 28, 2026): the Play Store file (.aab) is signed with a private UPLOAD key that is NOT in this repo.
It is stored only as GitHub Actions secrets (ANDROID_UPLOAD_KEYSTORE, ANDROID_UPLOAD_STORE_PASSWORD,
ANDROID_UPLOAD_KEY_ALIAS, ANDROID_UPLOAD_KEY_PASSWORD) and in the owner's private backup.
Each app-wrap build then attaches "makers-nook-google-play" (the .aab) under the run's Artifacts. Upload that file in Play Console.
