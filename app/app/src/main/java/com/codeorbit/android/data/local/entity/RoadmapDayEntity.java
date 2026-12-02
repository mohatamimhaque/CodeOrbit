package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_roadmap_days")
public class RoadmapDayEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    public int dayNumber;
    public String dayType;
    public String title;
    public int monthNumber;
}
