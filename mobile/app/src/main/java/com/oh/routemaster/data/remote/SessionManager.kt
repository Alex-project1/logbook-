package com.oh.routemaster.data.remote

import android.content.Context
import com.oh.routemaster.data.local.TokenStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.withContext
import retrofit2.HttpException

fun isAuthTokenError(error: Throwable): Boolean {
    if (error is HttpException) {
        return error.code() == 401 || error.code() == 403
    }

    val message = error.message.orEmpty()

    return message.contains("Invalid or expired token", ignoreCase = true) ||
        message.contains("Unauthorized", ignoreCase = true) ||
        message.contains("token", ignoreCase = true) &&
        message.contains("expired", ignoreCase = true)
}

suspend fun refreshMobileSession(context: Context): String? {
    val tokenStore = TokenStore(context.applicationContext)
    val credentials = tokenStore.getRememberedCredentials() ?: return null

    val response = withContext(Dispatchers.IO) {
        ApiClient.api.login(
            MobileLoginRequest(
                login = credentials.login,
                password = credentials.password
            )
        )
    }

    tokenStore.saveAccessToken(response.accessToken)

    return response.accessToken
}

suspend fun <T> callWithSessionRetry(
    context: Context,
    accessToken: String,
    onSessionRefreshed: suspend (String) -> Unit = {},
    request: suspend (String) -> T
): T {
    val tokenStore = TokenStore(context.applicationContext)
    val currentToken = accessToken.ifBlank {
        tokenStore.accessTokenFlow.firstOrNull().orEmpty()
    }

    if (currentToken.isBlank()) {
        val refreshedToken = refreshMobileSession(context)
            ?: throw IllegalStateException("Saved login/password not found")

        onSessionRefreshed(refreshedToken)
        return request(refreshedToken)
    }

    try {
        return request(currentToken)
    } catch (error: Exception) {
        if (!isAuthTokenError(error)) {
            throw error
        }

        val refreshedToken = refreshMobileSession(context)
            ?: throw error

        onSessionRefreshed(refreshedToken)
        return request(refreshedToken)
    }
}
