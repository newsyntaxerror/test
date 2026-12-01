plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.urikkiri.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.urikkiri.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 2
        versionName = "v24-android-1.0"
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            // 디버그 키로 서명되는 debug 빌드를 배포용으로 씁니다(스토어 배포 아님).
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    packaging {
        resources.excludes += setOf("META-INF/*.kotlin_module")
    }

    lint {
        abortOnError = false
    }
}

dependencies {
}
