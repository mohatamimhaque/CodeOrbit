# CodeOrbit — Android Local Room Schema & Sync Mapping (`schema-app.md`)

**Local Engine:** AndroidX Room (SQLite)  
**Source of Truth Policy:** UI observes Room `LiveData` exclusively; network responses upsert into Room, and offline edits write to Room + `local_sync_queue`.

---

## 1. Room Entities (`@Entity`)

### User, Profile & Settings
| Room Entity Class | Table Name | Key Columns |
|---|---|---|
| `UserProfileEntity` | `local_profiles` | `id` (PK), `email`, `fullName`, `username`, `avatarUrl`, `bio`, `country`, `experienceLevel`, `learningGoalsJson`, `preferredPlatformsJson`, `dailyStudyGoalMinutes`, `preferredStudyDaysJson`, `timezone`, `onboardingCompleted`, `onboardingCurrentStep`, `updatedAtUtc` |
| `UserSettingsEntity` | `local_user_settings` | `userId` (PK), `theme`, `revisionIntervalsJson`, `notificationsEnabled`, `contestRemindersEnabled`, `defaultContestReminderMinutes`, `updatedAtUtc` |

### Offline Curriculum Cache (Read-Only Mirror of Shared Supabase Tables)
| Room Entity Class | Table Name | Key Columns |
|---|---|---|
| `RoadmapEntity` | `local_roadmaps` | `id` (PK), `slug`, `title`, `description`, `durationDays`, `currentVersionId` |
| `RoadmapDayEntity` | `local_roadmap_days` | `id` (PK), `roadmapVersionId`, `monthNumber`, `dayNumber`, `dayType`, `title`, `description` |
| `TopicEntity` | `local_topics` | `id` (PK), `topicSerial`, `name`, `levelNumber`, `levelName` |
| `ResourceEntity` | `local_resources` | `id` (PK), `title`, `resourceType`, `url`, `publisherOrChannel` |
| `DayResourceCrossRef` | `local_day_resources` | `roadmapDayId`, `resourceId`, `topicId`, `displayOrder` |
| `ProblemEntity` | `local_problems` | `id` (PK), `problemSerial`, `platform`, `externalProblemId`, `title`, `url`, `difficulty`, `tagsJson` |
| `DayProblemCrossRef` | `local_day_problems` | `roadmapDayId`, `problemId`, `isRevisionReference`, `displayOrder` |
| `DailyTaskEntity` | `local_daily_tasks` | `id` (PK), `roadmapDayId`, `taskType`, `resourceId`, `problemId`, `title`, `displayOrder` |

### User Progress & Offline-Editable Entities
| Room Entity Class | Table Name | Sync Columns |
|---|---|---|
| `RoadmapEnrollmentEntity` | `local_enrollments` | `id` (PK), `userId`, `roadmapId`, `roadmapVersionId`, `status`, `startDate`, `currentDayNumber`, `updatedAtUtc` |
| `TaskProgressEntity` | `local_task_progress` | `id` (PK), `enrollmentId`, `dailyTaskId`, `status`, `scheduledDate`, `personalNote`, `completedAtUtc`, `syncVersion`, `isDirty`, `updatedAtUtc` |
| `ProblemProgressEntity` | `local_problem_progress` | `id` (PK), `problemId`, `status`, `firstAttemptedAtUtc`, `solvedAtUtc`, `timeSpentSeconds`, `attemptCount`, `syncVersion`, `isDirty`, `updatedAtUtc` |
| `ProblemNoteEntity` | `local_problem_notes` | `id` (PK), `problemId`, `category`, `title`, `contentMarkdown`, `isDeleted`, `syncVersion`, `isDirty`, `hasConflict`, `conflictServerMarkdown`, `updatedAtUtc` |
| `ProblemBookmarkEntity` | `local_problem_bookmarks` | `id` (PK), `problemId`, `folder`, `isDeleted`, `isDirty`, `createdAtUtc` |
| `RevisionEntity` | `local_revisions` | `id` (PK), `problemId`, `intervalStep`, `intervalDays`, `dueDate`, `status`, `revisionNotes`, `completedAtUtc`, `syncVersion`, `isDirty`, `updatedAtUtc` |
| `PlatformProfileCacheEntity` | `local_platform_profiles` | `platform` (PK), `handle`, `rating`, `maxRating`, `rankTitle`, `totalSolved`, `easySolved`, `mediumSolved`, `hardSolved`, `statsJson`, `lastSyncedAtUtc` |

### Android-Only Contest & Reminder Entities
| Room Entity Class | Table Name | Key Columns |
|---|---|---|
| `ContestEntity` | `local_contests` | `id` (PK), `platform`, `externalContestId`, `title`, `officialUrl`, `registrationUrl`, `startTimeUtc`, `endTimeUtc`, `durationSeconds`, `isNewlyDiscovered`, `discoveredAtUtc` |
| `ContestRegistrationEntity` | `local_contest_registrations` | `contestId` (PK), `registrationStatus` (`discovered`/`registered`/`participated`/`missed`/`completed`), `postContestNotes`, `registeredAtUtc`, `isDirty`, `updatedAtUtc` |
| `ContestReminderEntity` | `local_reminders` | `id` (PK), `contestId`, `remindBeforeMinutes`, `remindAtUtc`, `isActive`, `isTriggered`, `workRequestTag`, `isDirty`, `updatedAtUtc` |

### Reliable Synchronization Queue
```java
@Entity(tableName = "local_sync_queue")
public class SyncQueueItem {
    @PrimaryKey(autoGenerate = true)
    public long queueId;
    @NonNull public String entityType; // "task_progress", "problem_progress", "problem_note", "revision", "bookmark", "contest_reg", "reminder"
    @NonNull public String entityId;
    @NonNull public String operation;  // "upsert", "delete"
    @NonNull public String payloadJson;
    public int baseSyncVersion;
    public int retryCount;
    public String lastError;
    public long createdAtEpochMs;
}
```

---

## 2. Database Migration & Logout Hygiene

- `CodeOrbitDatabase` uses Room `Migration` objects for version upgrades (no `fallbackToDestructiveMigration()` in production).
- On explicit **Logout** (only after confirming no unsynced `local_sync_queue` items or warning the user), user-private Room tables are cleared while shared curriculum tables (`local_roadmaps`, `local_topics`, `local_problems`, `local_resources`) may be retained for instant re-login.
