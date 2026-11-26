import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun readWebPackageVersion(): String {
    val pkg = rootProject.file("../web/package.json")
    if (!pkg.exists()) return "1.0.0"
    val match = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(pkg.readText())
    return match?.groupValues?.getOrNull(1) ?: "1.0.0"
}

val debugKeystoreFile = File(
    System.getenv("QM_KEYSTORE_PATH")
        ?: "${System.getProperty("user.home")}/.android/debug.keystore"
)

android {
    namespace = "com.questmark.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.questmark.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = readWebPackageVersion()
    }

    signingConfigs {
        create("releaseLocal") {
            if (debugKeystoreFile.exists()) {
                storeFile = debugKeystoreFile
                storePassword = System.getenv("QM_KEYSTORE_PASS") ?: "android"
                keyAlias = System.getenv("QM_KEY_ALIAS") ?: "androiddebugkey"
                keyPassword = System.getenv("QM_KEY_PASS") ?: "android"
            }
        }
    }

    buildTypes {
        debug {
            isDebuggable = true
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (debugKeystoreFile.exists()) {
                signingConfigs.getByName("releaseLocal")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
