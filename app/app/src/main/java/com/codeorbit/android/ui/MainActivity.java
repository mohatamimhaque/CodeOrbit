package com.codeorbit.android.ui;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.navigation.NavController;
import androidx.navigation.fragment.NavHostFragment;
import androidx.navigation.ui.NavigationUI;
import androidx.work.Constraints;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.core.sync.SyncWorker;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.entity.ProblemEntity;
import com.codeorbit.android.data.local.entity.RoadmapDayEntity;
import com.google.android.material.bottomnavigation.BottomNavigationView;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;

import retrofit2.Response;

public class MainActivity extends AppCompatActivity {
    private TextView tvOfflineBanner;
    private ConnectivityManager.NetworkCallback netCallback;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SecureSessionManager session = new SecureSessionManager(this);
        AppCompatDelegate.setDefaultNightMode(
                "light".equals(session.getTheme())
                        ? AppCompatDelegate.MODE_NIGHT_NO
                        : AppCompatDelegate.MODE_NIGHT_YES
        );
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        tvOfflineBanner = findViewById(R.id.tvOfflineBanner);
        BottomNavigationView bottomNav = findViewById(R.id.bottomNav);
        NavHostFragment navHost = (NavHostFragment) getSupportFragmentManager()
                .findFragmentById(R.id.navHostFragment);
        if (navHost != null) {
            NavController navController = navHost.getNavController();
            NavigationUI.setupWithNavController(bottomNav, navController);
            if ("contests".equals(getIntent().getStringExtra("open_tab"))) {
                navController.navigate(R.id.contestsFragment);
            }
        }

        monitorConnectivity();
        bootstrapOfflineCache();
    }

    private void monitorConnectivity() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;

        Network active = cm.getActiveNetwork();
        NetworkCapabilities caps = active != null ? cm.getNetworkCapabilities(active) : null;
        boolean online = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        tvOfflineBanner.setVisibility(online ? View.GONE : View.VISIBLE);

        netCallback = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull Network network) {
                runOnUiThread(() -> tvOfflineBanner.setVisibility(View.GONE));
                OneTimeWorkRequest flush = new OneTimeWorkRequest.Builder(SyncWorker.class)
                        .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                        .build();
                WorkManager.getInstance(MainActivity.this).enqueue(flush);
            }

            @Override
            public void onLost(@NonNull Network network) {
                runOnUiThread(() -> tvOfflineBanner.setVisibility(View.VISIBLE));
            }
        };
        cm.registerDefaultNetworkCallback(netCallback);
    }

    private void bootstrapOfflineCache() {
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                Response<JsonObject> resp = ApiClient.getApiService(this).bootstrapCurriculum().execute();
                if (!resp.isSuccessful() || resp.body() == null) return;
                JsonObject body = resp.body();

                List<RoadmapDayEntity> days = new ArrayList<>();
                if (body.has("days") && body.get("days").isJsonArray()) {
                    for (JsonElement el : body.getAsJsonArray("days")) {
                        JsonObject d = el.getAsJsonObject();
                        RoadmapDayEntity e = new RoadmapDayEntity();
                        e.id = d.get("id").getAsString();
                        e.dayNumber = d.get("day_number").getAsInt();
                        e.dayType = d.get("day_type").getAsString();
                        e.title = d.get("title").getAsString();
                        e.monthNumber = ((e.dayNumber - 1) / 30) + 1;
                        days.add(e);
                    }
                }

                List<ProblemEntity> probs = new ArrayList<>();
                if (body.has("problems") && body.get("problems").isJsonArray()) {
                    JsonArray pArr = body.getAsJsonArray("problems");
                    for (JsonElement el : pArr) {
                        JsonObject p = el.getAsJsonObject();
                        ProblemEntity pe = new ProblemEntity();
                        pe.id = p.get("id").getAsString();
                        pe.problemSerial = p.has("problem_serial") && !p.get("problem_serial").isJsonNull()
                                ? p.get("problem_serial").getAsInt() : 0;
                        pe.platform = p.get("platform").getAsString();
                        pe.externalProblemId = p.get("external_problem_id").getAsString();
                        pe.title = p.get("title").getAsString();
                        pe.url = p.get("url").getAsString();
                        pe.difficulty = p.get("difficulty").getAsString();
                        probs.add(pe);
                    }
                }

                CodeOrbitDatabase db = CodeOrbitDatabase.getInstance(this);
                if (!days.isEmpty()) db.dao().upsertRoadmapDays(days);
                if (!probs.isEmpty()) db.dao().upsertProblems(probs);
            } catch (Exception ignored) {
                // Offline launch seamlessly uses previously cached Room data
            }
        });
    }

    @Override
    protected void onDestroy() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm != null && netCallback != null) {
            cm.unregisterNetworkCallback(netCallback);
        }
        super.onDestroy();
    }
}
