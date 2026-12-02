# Questmark v3.1 Android R8 / ProGuard Release Rules
# Preserve runtime annotations, generics, and JS bridge contracts.

-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod

# Keep NativeBridge and every @JavascriptInterface method exposed to WebView JS
-keep class com.questmark.app.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class com.questmark.app.NativeBridge {
    @android.webkit.JavascriptInterface <methods>;
}
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Keep WebView / WebChromeClient / SaveService / AndroidX WebKit reflective entrypoints
-keep class com.questmark.app.MainActivity { *; }
-keep class com.questmark.app.QmWebChromeClient { *; }
-keep class com.questmark.app.SaveService { *; }
-keep class androidx.webkit.** { *; }
-dontwarn androidx.webkit.**
