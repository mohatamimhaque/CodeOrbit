package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_revisions")
public class RevisionEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    @NonNull
    public String problemId = "";
    public String problemTitle;
    public String difficulty;
    public int intervalStep;
    public int intervalDays;
    public String dueDate;
    public String status = "pending";
    public int syncVersion = 1;
    public boolean isDirty;
}
