package com.codeorbit.android;

import android.app.Application;

import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.codeorbit.android.core.notifications.NotificationHelper;
import com.codeorbit.android.core.sync.ContestDiscoveryWorker;
import com.codeorbit.android.core.sync.SyncWorker;

import java.util.concurrent.TimeUnit;

public class CodeOrbitApplication extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        NotificationHelper.createNotificationChannels(this);
        scheduleBackgroundWorkers();
    }

    private void scheduleBackgroundWorkers() {
        Constraints netConstraints = new Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build();

        PeriodicWorkRequest syncWork = new PeriodicWorkRequest.Builder(
                SyncWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(netConstraints)
                .build();
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                "codeorbit_periodic_sync",
                ExistingPeriodicWorkPolicy.KEEP,
                syncWork
        );

        // Daily contest discovery for LeetCode & Codeforces (Android-exclusive)
        PeriodicWorkRequest contestWork = new PeriodicWorkRequest.Builder(
                ContestDiscoveryWorker.class, 24, TimeUnit.HOURS)
                .setConstraints(netConstraints)
                .build();
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
                "codeorbit_contest_discovery",
                ExistingPeriodicWorkPolicy.KEEP,
                contestWork
        );
    }
}
