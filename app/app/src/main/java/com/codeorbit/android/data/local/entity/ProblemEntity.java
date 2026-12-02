package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_problems")
public class ProblemEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    public int problemSerial;
    public String platform;
    public String externalProblemId;
    public String title;
    public String url;
    public String difficulty;
    public String userStatus = "not_started";
    public boolean isBookmarked;
    public int syncVersion = 1;
    public boolean isDirty;
}
