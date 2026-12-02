package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_sync_queue")
public class SyncQueueItem {
    @PrimaryKey(autoGenerate = true)
    public long queueId;
    @NonNull
    public String entityType = "";
    @NonNull
    public String entityId = "";
    @NonNull
    public String operation = "upsert";
    @NonNull
    public String payloadJson = "{}";
    public int baseSyncVersion = 1;
    public int retryCount = 0;
    public long createdAtEpochMs = System.currentTimeMillis();
}
