package com.codeorbit.android.core.notifications;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ContestReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String title = intent.getStringExtra("contest_title");
        String id = intent.getStringExtra("reminder_id");
        NotificationHelper.showNotification(
                context,
                NotificationHelper.CHANNEL_REMINDERS,
                (id != null ? id.hashCode() : 1001),
                "Contest Starting Soon",
                title != null ? title : "Your registered coding contest is starting soon!"
        );
    }
}
