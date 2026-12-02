package com.codeorbit.android.core.sync;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.dao.CodeOrbitDao;
import com.codeorbit.android.data.local.entity.SyncQueueItem;
import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.util.List;

import retrofit2.Response;

public class SyncWorker extends Worker {
    public SyncWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        SecureSessionManager session = new SecureSessionManager(getApplicationContext());
        if (!session.isLoggedIn()) return Result.success();

        CodeOrbitDao dao = CodeOrbitDatabase.getInstance(getApplicationContext()).dao();
        List<SyncQueueItem> pending = dao.getPendingQueueSync();
        if (pending.isEmpty()) return Result.success();

        JsonArray mutations = new JsonArray();
        for (SyncQueueItem item : pending) {
            JsonObject m = new JsonObject();
            m.addProperty("queue_id", item.queueId);
            m.addProperty("entity_type", item.entityType);
            m.addProperty("entity_id", item.entityId);
            m.addProperty("operation", item.operation);
            m.addProperty("base_sync_version", item.baseSyncVersion);
            m.add("payload", JsonParser.parseString(item.payloadJson).getAsJsonObject());
            mutations.add(m);
        }

        JsonObject body = new JsonObject();
        body.add("mutations", mutations);

        try {
            Response<JsonObject> resp = ApiClient.getApiService(getApplicationContext())
                    .syncBatch(body)
                    .execute();
            if (!resp.isSuccessful() || resp.body() == null) {
                return Result.retry();
            }
            JsonArray results = resp.body().getAsJsonArray("results");
            for (JsonElement el : results) {
                JsonObject r = el.getAsJsonObject();
                long qid = r.get("queue_id").getAsLong();
                String status = r.get("status").getAsString();
                if ("applied".equals(status)) {
                    dao.deleteQueueItem(qid);
                } else if ("conflict".equals(status) && r.has("server_record")) {
                    JsonObject srv = r.getAsJsonObject("server_record");
                    dao.markNoteConflict(
                            srv.get("id").getAsString(),
                            srv.get("content_markdown").getAsString(),
                            srv.get("sync_version").getAsInt()
                    );
                    dao.deleteQueueItem(qid);
                }
            }
            return Result.success();
        } catch (Exception e) {
            return Result.retry();
        }
    }
}
