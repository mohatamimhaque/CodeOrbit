package com.codeorbit.android.core.auth;

import com.google.gson.JsonObject;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.POST;
import retrofit2.http.Query;

public interface SupabaseAuthApi {
    @POST("auth/v1/otp")
    Call<JsonObject> requestEmailOtp(@Body JsonObject body);

    @POST("auth/v1/verify")
    Call<JsonObject> verifyEmailOtp(@Body JsonObject body);

    @POST("auth/v1/token")
    Call<JsonObject> refreshSession(
            @Query("grant_type") String grantType,
            @Body JsonObject body
    );

    @POST("auth/v1/logout")
    Call<Void> logout();
}
