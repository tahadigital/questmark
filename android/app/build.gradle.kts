import java.io.File

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun readWebPackageVersion(): String {
    val pkg = rootProject.file("../web/package.json")
    if (!pkg.exists()) return "3.0.0"
    val match = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"").find(pkg.readText())
    return match?.groupValues?.getOrNull(1) ?: "3.0.0"
}

val envKeystorePath = System.getenv("QM_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val customKeystoreFile = envKeystorePath?.let { File(it) }
if (customKeystoreFile != null && !customKeystoreFile.exists()) {
    error("QM_KEYSTORE_PATH does not exist: ${customKeystoreFile.absolutePath}")
}
val defaultDebugKeystoreFile = File("${System.getProperty("user.home")}/.android/debug.keystore")

val useCustomReleaseKeystore = customKeystoreFile != null
val activeReleaseKeystore: File? = when {
    useCustomReleaseKeystore -> customKeystoreFile
    defaultDebugKeystoreFile.exists() -> defaultDebugKeystoreFile
    else -> null
}

android {
    namespace = "com.questmark.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.questmark.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = readWebPackageVersion()
    }

    signingConfigs {
        create("release") {
            if (activeReleaseKeystore != null) {
                storeFile = activeReleaseKeystore
                if (useCustomReleaseKeystore) {
                    storePassword = System.getenv("QM_KEYSTORE_PASS")
                        ?: error("QM_KEYSTORE_PASS env var is required when QM_KEYSTORE_PATH is set")
                    keyAlias = System.getenv("QM_KEY_ALIAS")
                        ?: error("QM_KEY_ALIAS env var is required when QM_KEYSTORE_PATH is set")
                    keyPassword = System.getenv("QM_KEY_PASS")
                        ?: System.getenv("QM_KEYSTORE_PASS")
                        ?: error("QM_KEY_PASS env var is required when QM_KEYSTORE_PATH is set")
                } else {
                    storePassword = System.getenv("QM_KEYSTORE_PASS") ?: "android"
                    keyAlias = System.getenv("QM_KEY_ALIAS") ?: "androiddebugkey"
                    keyPassword = System.getenv("QM_KEY_PASS") ?: "android"
                }
            }
        }
    }

    buildTypes {
        debug {
            isDebuggable = true
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
            signingConfig = if (activeReleaseKeystore != null) {
                signingConfigs.getByName("release")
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
