package com.codeorbit.android.core.notifications;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import com.codeorbit.android.R;
import com.codeorbit.android.ui.MainActivity;

public class NotificationHelper {
    public static final String CHANNEL_CONTESTS = "codeorbit_contests";
    public static final String CHANNEL_REMINDERS = "codeorbit_reminders";

    public static void createNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null) return;

            NotificationChannel contests = new NotificationChannel(
                    CHANNEL_CONTESTS,
                    "Upcoming Contests",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            contests.setDescription("Notifications for newly discovered LeetCode & Codeforces contests");
            nm.createNotificationChannel(contests);

            NotificationChannel reminders = new NotificationChannel(
                    CHANNEL_REMINDERS,
                    "Contest Participation Reminders",
                    NotificationManager.IMPORTANCE_HIGH
            );
            reminders.setDescription("Scheduled local reminders before registered coding contests");
            nm.createNotificationChannel(reminders);
        }
    }

    public static void showNotification(Context context, String channelId, int id, String title, String body) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.putExtra("open_tab", "contests");
        PendingIntent pi = PendingIntent.getActivity(
                context, id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_codeorbit_orbit)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .setPriority(NotificationCompat.PRIORITY_HIGH);

        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.notify(id, builder.build());
        }
    }

    public static void scheduleContestReminder(Context context, String reminderId, String title, long triggerAtEpochMs) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(context, ContestReminderReceiver.class);
        intent.putExtra("reminder_id", reminderId);
        intent.putExtra("contest_title", title);

        int reqCode = reminderId.hashCode();
        PendingIntent pi = PendingIntent.getBroadcast(
                context, reqCode, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtEpochMs, pi);
    }

    public static void cancelContestReminder(Context context, String reminderId) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, ContestReminderReceiver.class);
        PendingIntent pi = PendingIntent.getBroadcast(
                context, reminderId.hashCode(), intent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi != null) {
            am.cancel(pi);
            pi.cancel();
        }
    }
}
