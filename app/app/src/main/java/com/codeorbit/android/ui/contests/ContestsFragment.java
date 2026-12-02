package com.codeorbit.android.ui.contests;

import android.app.AlertDialog;
import android.net.Uri;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsIntent;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.work.Constraints;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.core.notifications.NotificationHelper;
import com.codeorbit.android.core.sync.ContestDiscoveryWorker;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.entity.ContestEntity;
import com.codeorbit.android.ui.common.OrbitProgressView;
import com.codeorbit.android.ui.common.SimpleCardAdapter;
import com.google.android.material.button.MaterialButton;
import com.google.gson.JsonObject;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;

public class ContestsFragment extends Fragment {
    private OrbitProgressView loader;
    private TextView tvSubtitle;
    private ContestEntity pendingRegContest;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_list_screen, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        TextView tvTitle = view.findViewById(R.id.tvHeaderTitle);
        tvSubtitle = view.findViewById(R.id.tvHeaderSubtitle);
        loader = view.findViewById(R.id.screenLoader);
        MaterialButton btnRefresh = view.findViewById(R.id.btnHeaderAction);
        RecyclerView rv = view.findViewById(R.id.recyclerList);

        tvTitle.setText("Upcoming Contests (Android Only)");
        String lastCheck = new SecureSessionManager(requireContext()).getLastContestCheckUtc();
        tvSubtitle.setText("Last checked: " + (lastCheck != null ? lastCheck : "Tap refresh") + " · TZ: Asia/Dhaka");

        btnRefresh.setVisibility(View.VISIBLE);
        btnRefresh.setText("Refresh");
        btnRefresh.setOnClickListener(v -> triggerManualRefresh());

        SimpleCardAdapter adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);

        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("MMM dd, HH:mm z").withZone(ZoneId.of("Asia/Dhaka"));

        CodeOrbitDatabase.getInstance(requireContext()).dao().observeContests()
                .observe(getViewLifecycleOwner(), contests -> {
                    loader.setVisibility(View.GONE);
                    List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
                    if (contests != null) {
                        for (ContestEntity c : contests) {
                            String formattedTime = c.startTimeUtc;
                            try {
                                formattedTime = fmt.format(Instant.parse(c.startTimeUtc));
                            } catch (Exception ignored) {}
                            rows.add(new SimpleCardAdapter.CardRow(
                                    c.id,
                                    c.title,
                                    c.platform.toUpperCase() + " · " + formattedTime + " · " + c.registrationStatus,
                                    "Register",
                                    () -> openRegistration(c),
                                    "Set Reminder",
                                    () -> showReminderPicker(c)
                            ));
                        }
                    }
                    adapter.submit(rows);
                });

        if (lastCheck == null) {
            triggerManualRefresh();
        }
    }

    private void triggerManualRefresh() {
        loader.setVisibility(View.VISIBLE);
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(ContestDiscoveryWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build();
        WorkManager.getInstance(requireContext()).enqueue(req);
    }

    private void openRegistration(ContestEntity c) {
        pendingRegContest = c;
        String url = c.registrationUrl != null ? c.registrationUrl : c.officialUrl;
        new CustomTabsIntent.Builder().build().launchUrl(requireContext(), Uri.parse(url));
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingRegContest != null) {
            ContestEntity c = pendingRegContest;
            pendingRegContest = null;
            new AlertDialog.Builder(requireContext())
                    .setTitle("Contest Registration")
                    .setMessage("Did you complete registration for \"" + c.title + "\" on the official site?")
                    .setPositiveButton("Mark Registered", (d, w) -> markRegistered(c))
                    .setNegativeButton("Not Yet", null)
                    .show();
        }
    }

    private void markRegistered(ContestEntity c) {
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject body = new JsonObject();
                body.addProperty("registration_status", "registered");
                ApiClient.getApiService(requireContext()).updateContestRegistration(c.id, body).execute();
            } catch (Exception ignored) {}
        });
        Toast.makeText(requireContext(), "Marked registered! You can now set a reminder.", Toast.LENGTH_SHORT).show();
    }

    private void showReminderPicker(ContestEntity c) {
        String[] labels = {"1 day before", "1 hour before", "15 minutes before"};
        int[] mins = {1440, 60, 15};
        new AlertDialog.Builder(requireContext())
                .setTitle("Remind Me Before " + c.title)
                .setItems(labels, (d, which) -> scheduleReminder(c, mins[which]))
                .show();
    }

    private void scheduleReminder(ContestEntity c, int minutesBefore) {
        try {
            Instant start = Instant.parse(c.startTimeUtc);
            Instant remindAt = start.minusSeconds(minutesBefore * 60L);
            String remId = UUID.randomUUID().toString();
            NotificationHelper.scheduleContestReminder(requireContext(), remId, c.title, remindAt.toEpochMilli());

            Executors.newSingleThreadExecutor().execute(() -> {
                try {
                    JsonObject body = new JsonObject();
                    body.addProperty("remind_before_minutes", minutesBefore);
                    body.addProperty("remind_at_utc", remindAt.toString());
                    ApiClient.getApiService(requireContext()).createContestReminder(c.id, body).execute();
                } catch (Exception ignored) {}
            });
            Toast.makeText(requireContext(), "Reminder scheduled (" + minutesBefore + "m before)", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(requireContext(), "Could not schedule reminder for this timestamp", Toast.LENGTH_SHORT).show();
        }
    }
}
