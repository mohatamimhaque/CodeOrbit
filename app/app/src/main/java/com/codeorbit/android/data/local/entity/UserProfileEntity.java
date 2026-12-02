package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_profiles")
public class UserProfileEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    public String email;
    public String fullName;
    public String username;
    public String bio;
    public String country;
    public String experienceLevel;
    public int dailyStudyGoalMinutes = 180;
    public String timezone = "Asia/Dhaka";
    public boolean onboardingCompleted;
    public int onboardingCurrentStep = 1;
}
