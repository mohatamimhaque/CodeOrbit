package com.codeorbit.android.core.sync;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.core.notifications.NotificationHelper;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.dao.CodeOrbitDao;
import com.codeorbit.android.data.local.entity.ContestEntity;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

import retrofit2.Response;

public class ContestDiscoveryWorker extends Worker {
    public ContestDiscoveryWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        SecureSessionManager session = new SecureSessionManager(getApplicationContext());
        if (!session.isLoggedIn()) return Result.success();

        try {
            Response<JsonObject> resp = ApiClient.getApiService(getApplicationContext())
                    .getUpcomingContests(true)
                    .execute();
            if (!resp.isSuccessful() || resp.body() == null) {
                return Result.retry();
            }

            CodeOrbitDao dao = CodeOrbitDatabase.getInstance(getApplicationContext()).dao();
            Set<String> knownIds = new HashSet<>(dao.getAllContestIdsSync());

            JsonArray arr = resp.body().getAsJsonArray("contests");
            List<ContestEntity> toSave = new ArrayList<>();
            int newlyDiscovered = 0;

            for (JsonElement el : arr) {
                JsonObject obj = el.getAsJsonObject();
                ContestEntity c = new ContestEntity();
                c.id = obj.get("id").getAsString();
                c.platform = obj.get("platform").getAsString();
                c.externalContestId = obj.get("external_contest_id").getAsString();
                c.title = obj.get("title").getAsString();
                c.officialUrl = obj.get("official_url").getAsString();
                c.registrationUrl = obj.has("registration_url") && !obj.get("registration_url").isJsonNull()
                        ? obj.get("registration_url").getAsString()
                        : c.officialUrl;
                c.startTimeUtc = obj.get("start_time_utc").getAsString();
                c.durationSeconds = obj.has("duration_seconds") && !obj.get("duration_seconds").isJsonNull()
                        ? obj.get("duration_seconds").getAsInt()
                        : 7200;
                c.registrationStatus = obj.has("registration_status")
                        ? obj.get("registration_status").getAsString()
                        : "discovered";
                c.isNewlyDiscovered = !knownIds.contains(c.id);
                if (c.isNewlyDiscovered) newlyDiscovered++;
                toSave.add(c);
            }

            dao.upsertContests(toSave);
            if (resp.body().has("checked_at_utc")) {
                session.setLastContestCheckUtc(resp.body().get("checked_at_utc").getAsString());
            }

            if (newlyDiscovered > 0) {
                NotificationHelper.showNotification(
                        getApplicationContext(),
                        NotificationHelper.CHANNEL_CONTESTS,
                        2026,
                        "New Coding Contests Discovered",
                        newlyDiscovered + " upcoming LeetCode/Codeforces contest(s) found. Tap to register or set reminders."
                );
            }
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }
}
