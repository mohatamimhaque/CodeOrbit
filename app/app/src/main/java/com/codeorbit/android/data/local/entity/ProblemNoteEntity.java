package com.codeorbit.android.data.local.entity;

import androidx.annotation.NonNull;
import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "local_problem_notes")
public class ProblemNoteEntity {
    @PrimaryKey
    @NonNull
    public String id = "";
    @NonNull
    public String problemId = "";
    public String category = "general";
    public String title;
    @NonNull
    public String contentMarkdown = "";
    public int syncVersion = 1;
    public boolean isDirty;
    public boolean hasConflict;
    public String conflictServerMarkdown;
    public String updatedAtUtc;
}
