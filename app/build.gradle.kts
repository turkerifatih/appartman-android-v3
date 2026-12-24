plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }

val fcmTest = providers.gradleProperty("apFcmTest").orNull == "true"

android {
    namespace = "com.appartman.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.appartman.app"
        minSdk = 23
        targetSdk = 35
        versionCode = 34000
        versionName = "3.4.0"
    }
    buildTypes {
        debug {
            applicationIdSuffix = ".v3test"
            isDebuggable = true
        }
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    if (fcmTest) {
        check(file("src/fcmTest/local/res/values/firebase.xml").isFile) {
            "Önce node app/src/fcmTest/prepare.mjs çalıştırın."
        }
        sourceSets.getByName("debug") {
            java.srcDir("src/fcmTest/java")
            res.srcDir("src/fcmTest/local/res")
            manifest.srcFile("src/fcmTest/AndroidManifest.xml")
        }
    }
}

dependencies {
    if (fcmTest) add("debugImplementation", "com.google.firebase:firebase-messaging:25.1.2")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.documentfile:documentfile:1.0.1")
}
