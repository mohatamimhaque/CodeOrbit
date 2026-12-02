package com.codeorbit.android.data.local.dao;

import androidx.lifecycle.LiveData;
import androidx.room.Dao;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;

import com.codeorbit.android.data.local.entity.ContestEntity;
import com.codeorbit.android.data.local.entity.ProblemEntity;
import com.codeorbit.android.data.local.entity.ProblemNoteEntity;
import com.codeorbit.android.data.local.entity.RevisionEntity;
import com.codeorbit.android.data.local.entity.RoadmapDayEntity;
import com.codeorbit.android.data.local.entity.SyncQueueItem;
import com.codeorbit.android.data.local.entity.UserProfileEntity;

import java.util.List;

@Dao
public interface CodeOrbitDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertProfile(UserProfileEntity profile);

    @Query("SELECT * FROM local_profiles LIMIT 1")
    UserProfileEntity getProfileSync();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertProblems(List<ProblemEntity> problems);

    @Query("SELECT * FROM local_problems ORDER BY problemSerial ASC")
    LiveData<List<ProblemEntity>> observeProblems();

    @Query("UPDATE local_problems SET userStatus = :status, isDirty = 1, syncVersion = syncVersion + 1 WHERE id = :problemId")
    void updateProblemStatusLocal(String problemId, String status);

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertNotes(List<ProblemNoteEntity> notes);

    @Query("SELECT * FROM local_problem_notes WHERE problemId = :problemId ORDER BY updatedAtUtc DESC")
    LiveData<List<ProblemNoteEntity>> observeNotesForProblem(String problemId);

    @Query("UPDATE local_problem_notes SET hasConflict = 1, conflictServerMarkdown = :serverMd, syncVersion = :serverVersion WHERE id = :noteId")
    void markNoteConflict(String noteId, String serverMd, int serverVersion);

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertRoadmapDays(List<RoadmapDayEntity> days);

    @Query("SELECT * FROM local_roadmap_days ORDER BY dayNumber ASC")
    LiveData<List<RoadmapDayEntity>> observeRoadmapDays();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertRevisions(List<RevisionEntity> revisions);

    @Query("SELECT * FROM local_revisions ORDER BY dueDate ASC")
    LiveData<List<RevisionEntity>> observeRevisions();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void upsertContests(List<ContestEntity> contests);

    @Query("SELECT * FROM local_contests ORDER BY startTimeUtc ASC")
    LiveData<List<ContestEntity>> observeContests();

    @Query("SELECT id FROM local_contests")
    List<String> getAllContestIdsSync();

    @Insert
    long enqueueSync(SyncQueueItem item);

    @Query("SELECT * FROM local_sync_queue ORDER BY createdAtEpochMs ASC")
    List<SyncQueueItem> getPendingQueueSync();

    @Query("SELECT COUNT(*) FROM local_sync_queue")
    LiveData<Integer> observePendingSyncCount();

    @Query("DELETE FROM local_sync_queue WHERE queueId = :queueId")
    void deleteQueueItem(long queueId);

    @Query("DELETE FROM local_profiles")
    void clearProfile();

    @Query("DELETE FROM local_sync_queue")
    void clearSyncQueue();
}
