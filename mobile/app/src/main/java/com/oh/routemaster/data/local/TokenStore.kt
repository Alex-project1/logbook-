package com.oh.routemaster.data.local

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map

private val Context.dataStore by preferencesDataStore(name = "route_master_session")

data class SavedCredentials(
    val login: String,
    val password: String
)

class TokenStore(
    private val context: Context
) {
    private object Keys {
        val ACCESS_TOKEN = stringPreferencesKey("access_token")
        val REMEMBERED_LOGIN = stringPreferencesKey("remembered_login")
        val REMEMBERED_PASSWORD = stringPreferencesKey("remembered_password")
    }

    val accessTokenFlow = context.dataStore.data.map { preferences ->
        preferences[Keys.ACCESS_TOKEN]
    }

    val rememberedLoginFlow = context.dataStore.data.map { preferences ->
        preferences[Keys.REMEMBERED_LOGIN]
    }

    val rememberedPasswordFlow = context.dataStore.data.map { preferences ->
        preferences[Keys.REMEMBERED_PASSWORD]
    }

    suspend fun saveAccessToken(token: String) {
        context.dataStore.edit { preferences ->
            preferences[Keys.ACCESS_TOKEN] = token
        }
    }

    suspend fun saveRememberedCredentials(login: String, password: String) {
        context.dataStore.edit { preferences ->
            preferences[Keys.REMEMBERED_LOGIN] = login
            preferences[Keys.REMEMBERED_PASSWORD] = password
        }
    }

    suspend fun clearRememberedCredentials() {
        context.dataStore.edit { preferences ->
            preferences.remove(Keys.REMEMBERED_LOGIN)
            preferences.remove(Keys.REMEMBERED_PASSWORD)
        }
    }

    suspend fun getRememberedCredentials(): SavedCredentials? {
        val preferences = context.dataStore.data.first()
        val login = preferences[Keys.REMEMBERED_LOGIN].orEmpty().trim()
        val password = preferences[Keys.REMEMBERED_PASSWORD].orEmpty()

        if (login.isBlank() || password.isBlank()) {
            return null
        }

        return SavedCredentials(
            login = login,
            password = password
        )
    }

    suspend fun clear() {
        context.dataStore.edit { preferences ->
            preferences.clear()
        }
    }
}
