package com.codeorbit.android.core.network;

import android.content.Context;

import com.codeorbit.android.BuildConfig;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.auth.SupabaseAuthApi;
import com.google.gson.JsonObject;

import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import retrofit2.Response;
import retrofit2.Retrofit;
import retrofit2.converter.gson.GsonConverterFactory;

public class ApiClient {
    private static volatile CodeOrbitApiService apiService;
    private static volatile SupabaseAuthApi authApi;

    public static SupabaseAuthApi getSupabaseAuthApi(Context context) {
        if (authApi == null) {
            synchronized (ApiClient.class) {
                if (authApi == null) {
                    SecureSessionManager session = new SecureSessionManager(context);
                    OkHttpClient client = new OkHttpClient.Builder()
                            .connectTimeout(15, TimeUnit.SECONDS)
                            .readTimeout(20, TimeUnit.SECONDS)
                            .addInterceptor(chain -> {
                                Request.Builder b = chain.request().newBuilder()
                                        .header("apikey", BuildConfig.SUPABASE_ANON_KEY)
                                        .header("Content-Type", "application/json");
                                String token = session.getAccessToken();
                                if (token != null) {
                                    b.header("Authorization", "Bearer " + token);
                                }
                                return chain.proceed(b.build());
                            })
                            .build();

                    Retrofit retrofit = new Retrofit.Builder()
                            .baseUrl(BuildConfig.SUPABASE_URL + "/")
                            .client(client)
                            .addConverterFactory(GsonConverterFactory.create())
                            .build();
                    authApi = retrofit.create(SupabaseAuthApi.class);
                }
            }
        }
        return authApi;
    }

    public static CodeOrbitApiService getApiService(Context context) {
        if (apiService == null) {
            synchronized (ApiClient.class) {
                if (apiService == null) {
                    SecureSessionManager session = new SecureSessionManager(context);
                    OkHttpClient client = new OkHttpClient.Builder()
                            .connectTimeout(15, TimeUnit.SECONDS)
                            .readTimeout(25, TimeUnit.SECONDS)
                            .addInterceptor(chain -> {
                                Request.Builder b = chain.request().newBuilder()
                                        .header("Content-Type", "application/json");
                                String token = session.getAccessToken();
                                if (token != null) {
                                    b.header("Authorization", "Bearer " + token);
                                }
                                return chain.proceed(b.build());
                            })
                            .authenticator((route, response) -> {
                                if (response.request().header("X-Retry-Auth") != null) return null;
                                String refresh = session.getRefreshToken();
                                if (refresh == null) return null;
                                JsonObject body = new JsonObject();
                                body.addProperty("refresh_token", refresh);
                                Response<JsonObject> r = getSupabaseAuthApi(context)
                                        .refreshSession("refresh_token", body)
                                        .execute();
                                if (r.isSuccessful() && r.body() != null && r.body().has("access_token")) {
                                    String newAccess = r.body().get("access_token").getAsString();
                                    String newRefresh = r.body().has("refresh_token")
                                            ? r.body().get("refresh_token").getAsString()
                                            : refresh;
                                    session.saveSession(newAccess, newRefresh, session.getUserId(), session.getUserEmail());
                                    return response.request().newBuilder()
                                            .header("Authorization", "Bearer " + newAccess)
                                            .header("X-Retry-Auth", "1")
                                            .build();
                                }
                                return null;
                            })
                            .build();

                    Retrofit retrofit = new Retrofit.Builder()
                            .baseUrl(BuildConfig.API_BASE_URL)
                            .client(client)
                            .addConverterFactory(GsonConverterFactory.create())
                            .build();
                    apiService = retrofit.create(CodeOrbitApiService.class);
                }
            }
        }
        return apiService;
    }
}
