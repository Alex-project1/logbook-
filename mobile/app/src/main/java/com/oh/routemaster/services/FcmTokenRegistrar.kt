package com.oh.routemaster.services

import android.content.Context
import android.os.Build
import com.google.firebase.messaging.FirebaseMessaging
import com.oh.routemaster.data.remote.ApiClient
import com.oh.routemaster.data.remote.DeviceTokenRequest
import com.oh.routemaster.data.remote.callWithSessionRetry
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val fcmCoroutineScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

fun registerFcmToken(
    accessToken: String,
    onStatus: (String) -> Unit,
    onError: (String) -> Unit,
    context: Context? = null
) {
    FirebaseMessaging.getInstance().token
        .addOnSuccessListener { fcmToken: String ->
            fcmCoroutineScope.launch {
                try {
                    if (context != null) {
                        callWithSessionRetry(
                            context = context.applicationContext,
                            accessToken = accessToken
                        ) { validToken ->
                            ApiClient.api.registerDeviceToken(
                                authorization = "Bearer $validToken",
                                body = DeviceTokenRequest(
                                    token = fcmToken,
                                    platform = "android",
                                    deviceName = Build.MODEL
                                )
                            )
                        }
                    } else {
                        ApiClient.api.registerDeviceToken(
                            authorization = "Bearer $accessToken",
                            body = DeviceTokenRequest(
                                token = fcmToken,
                                platform = "android",
                                deviceName = Build.MODEL
                            )
                        )
                    }

                    withContext(Dispatchers.Main) {
                        onStatus("Сесію і push-токен оновлено")
                    }
                } catch (exception: Exception) {
                    exception.printStackTrace()

                    withContext(Dispatchers.Main) {
                        onError("Не вдалося оновити сесію або push-токен")
                    }
                }
            }
        }
        .addOnFailureListener { exception: Exception ->
            exception.printStackTrace()
            onError("Не вдалося отримати push-токен")
        }
}
