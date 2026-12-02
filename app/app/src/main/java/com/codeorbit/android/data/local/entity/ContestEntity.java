package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_contests")
public class ContestEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    public String platform;
    public String externalContestId;
    public String title;
    public String officialUrl;
    public String registrationUrl;
    public String startTimeUtc;
    public int durationSeconds;
    public String registrationStatus = "discovered";
    public String postContestNotes;
    public boolean isNewlyDiscovered;
}
