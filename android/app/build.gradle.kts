// GMBL TV for Android TV, Fire TV (from Fire OS 5) and phones: a WebView around the web app
// that the Home Assistant add-on serves. Plain Java, no libraries – keeps the APK tiny.
plugins {
    id("com.android.application")
}

val buildNumber = (System.getenv("GMBL_VERSION_CODE") ?: "1").toInt()

android {
    namespace = "at.gmbl.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "at.gmbl.tv"
        minSdk = 22 // Fire OS 5 (Fire TV Stick 1st/2nd gen)
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
    }

    signingConfigs {
        // Fixed key so updates install over the old app. Private repo, private use.
        create("gmbl") {
            storeFile = file("../keystore/gmbl.jks")
            storePassword = "gmbltv-local"
            keyAlias = "gmbl"
            keyPassword = "gmbltv-local"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("gmbl")
        }
        debug {
            signingConfig = signingConfigs.getByName("gmbl")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_1_8
        targetCompatibility = JavaVersion.VERSION_1_8
    }

    lint {
        checkReleaseBuilds = false
        abortOnError = false
    }
}
