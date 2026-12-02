package com.codeorbit.android.core.network;

import com.google.gson.JsonObject;

import retrofit2.Call;
import retrofit2.http.Body;
import retrofit2.http.DELETE;
import retrofit2.http.GET;
import retrofit2.http.PATCH;
import retrofit2.http.POST;
import retrofit2.http.PUT;
import retrofit2.http.Path;
import retrofit2.http.Query;

public interface CodeOrbitApiService {
    @GET("users/me/onboarding")
    Call<JsonObject> getOnboardingStatus();

    @PUT("users/me/onboarding")
    Call<JsonObject> saveOnboardingStep(@Body JsonObject payload);

    @POST("users/me/onboarding/complete")
    Call<JsonObject> completeOnboarding(@Body JsonObject payload);

    @GET("users/me/profile")
    Call<JsonObject> getMyProfile();

    @PUT("users/me/profile")
    Call<JsonObject> updateMyProfile(@Body JsonObject payload);

    @POST("devices/register")
    Call<JsonObject> registerDevice(@Body JsonObject payload);

    @GET("dashboard/today")
    Call<JsonObject> getTodayDashboard();

    @GET("roadmaps")
    Call<JsonObject> listRoadmaps();

    @GET("roadmaps/bootstrap")
    Call<JsonObject> bootstrapCurriculum();

    @GET("roadmaps/{roadmapId}/days")
    Call<JsonObject> getRoadmapDays(
            @Path("roadmapId") String roadmapId,
            @Query("month") int month,
            @Query("limit") int limit
    );

    @PATCH("tasks/{taskId}/progress")
    Call<JsonObject> updateTaskProgress(@Path("taskId") String taskId, @Body JsonObject payload);

    @PATCH("resources/{resourceId}/progress")
    Call<JsonObject> updateResourceProgress(@Path("resourceId") String resourceId, @Body JsonObject payload);

    @GET("problems")
    Call<JsonObject> listProblems(
            @Query("q") String q,
            @Query("platform") String platform,
            @Query("difficulty") String difficulty,
            @Query("status") String status,
            @Query("page") int page,
            @Query("limit") int limit
    );

    @PATCH("problems/{problemId}/progress")
    Call<JsonObject> updateProblemProgress(@Path("problemId") String problemId, @Body JsonObject payload);

    @POST("problems/{problemId}/notes")
    Call<JsonObject> createProblemNote(@Path("problemId") String problemId, @Body JsonObject payload);

    @GET("revisions")
    Call<JsonObject> listRevisions(@Query("bucket") String bucket);

    @PATCH("revisions/{revisionId}")
    Call<JsonObject> updateRevision(@Path("revisionId") String revisionId, @Body JsonObject payload);

    @GET("contests/upcoming")
    Call<JsonObject> getUpcomingContests(@Query("refresh") boolean refresh);

    @PUT("contests/{contestId}/registration")
    Call<JsonObject> updateContestRegistration(@Path("contestId") String contestId, @Body JsonObject payload);

    @POST("contests/{contestId}/reminders")
    Call<JsonObject> createContestReminder(@Path("contestId") String contestId, @Body JsonObject payload);

    @DELETE("reminders/{reminderId}")
    Call<JsonObject> cancelContestReminder(@Path("reminderId") String reminderId);

    @GET("sync/pull")
    Call<JsonObject> syncPull(@Query("since") String sinceIso);

    @POST("sync/batch")
    Call<JsonObject> syncBatch(@Body JsonObject payload);
}
