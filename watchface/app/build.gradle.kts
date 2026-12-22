plugins {
    id("com.android.application")
}

android {
    namespace = "se.akvarellvader.wff"
    compileSdk = 36

    defaultConfig {
        // Watch Face Format watch faces must not contain code. The id differs from the old
        // code-based version so both can be on the watch while switching over.
        applicationId = "se.akvarellvader.wff"
        minSdk = 36          // WFF version 4 = Wear OS 6+
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("debug")
        }
    }
}
