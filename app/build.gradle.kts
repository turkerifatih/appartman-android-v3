plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.appartman.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.appartman.app"
        minSdk = 23
        targetSdk = 35
        versionCode = 32000
        versionName = "3.2.0"
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".v3test"
            versionNameSuffix = "-TEST"
            isDebuggable = true
        }
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.documentfile:documentfile:1.0.1")
}
