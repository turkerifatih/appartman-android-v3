plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

val signingStore = System.getenv("ANDROID_KEYSTORE_PATH")
val signingReady = !signingStore.isNullOrBlank()

android {
    namespace = "com.appartman.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.appartman.app"
        minSdk = 23
        targetSdk = 35
        versionCode = 31100
        versionName = "3.1.1"
    }
    if (signingReady) {
        signingConfigs {
            create("release") {
                storeFile = file(signingStore!!)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        debug {
            applicationIdSuffix = ".v3test"
            versionNameSuffix = "-TEST"
            isDebuggable = true
        }
        release {
            isMinifyEnabled = false
            if (signingReady) signingConfig = signingConfigs.getByName("release")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.documentfile:documentfile:1.0.1")
}
