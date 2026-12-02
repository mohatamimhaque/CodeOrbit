package com.codeorbit.android.data.local;

import android.content.Context;

import androidx.room.Database;
import androidx.room.Room;
import androidx.room.RoomDatabase;

import com.codeorbit.android.data.local.dao.CodeOrbitDao;
import com.codeorbit.android.data.local.entity.ContestEntity;
import com.codeorbit.android.data.local.entity.ProblemEntity;
import com.codeorbit.android.data.local.entity.ProblemNoteEntity;
import com.codeorbit.android.data.local.entity.RevisionEntity;
import com.codeorbit.android.data.local.entity.RoadmapDayEntity;
import com.codeorbit.android.data.local.entity.SyncQueueItem;
import com.codeorbit.android.data.local.entity.UserProfileEntity;

@Database(
        entities = {
                UserProfileEntity.class,
                ProblemEntity.class,
                ProblemNoteEntity.class,
                RoadmapDayEntity.class,
                RevisionEntity.class,
                ContestEntity.class,
                SyncQueueItem.class
        },
        version = 1,
        exportSchema = false
)
public abstract class CodeOrbitDatabase extends RoomDatabase {
    private static volatile CodeOrbitDatabase INSTANCE;

    public abstract CodeOrbitDao dao();

    public static CodeOrbitDatabase getInstance(Context context) {
        if (INSTANCE == null) {
            synchronized (CodeOrbitDatabase.class) {
                if (INSTANCE == null) {
                    INSTANCE = Room.databaseBuilder(
                                    context.getApplicationContext(),
                                    CodeOrbitDatabase.class,
                                    "codeorbit_local.db"
                            )
                            .build();
                }
            }
        }
        return INSTANCE;
    }
}
