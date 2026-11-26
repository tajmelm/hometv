// HomeTV for Android TV, Fire TV (from Fire OS 5) and phones: a WebView around the web app
// that the Home Assistant add-on serves. Plain Java; the only library is Media3 (ExoPlayer) for
// films/episodes with Dolby sound, which the WebView's own player cannot decode.
plugins {
    id("com.android.application")
}

val buildNumber = (System.getenv("HOMETV_VERSION_CODE") ?: "1").toInt()

android {
    namespace = "at.hometv.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "at.hometv.app"
        minSdk = 22 // Fire OS 5 (Fire TV Stick 1st/2nd gen)
        targetSdk = 34
        versionCode = buildNumber
        versionName = "1.0.$buildNumber"
    }

    signingConfigs {
        // Fixed key so updates install over the old app. Private repo, private use.
        create("hometv") {
            storeFile = file("../keystore/hometv.jks")
            storePassword = "hometv-local"
            keyAlias = "hometv"
            keyPassword = "hometv-local"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("hometv")
        }
        debug {
            signingConfig = signingConfigs.getByName("hometv")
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

dependencies {
    val media3 = "1.4.1"
    implementation("androidx.media3:media3-exoplayer:$media3")
    implementation("androidx.media3:media3-exoplayer-hls:$media3")
    implementation("androidx.media3:media3-ui:$media3")
}
