package com.codeorbit.android.ui.onboarding;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.appcompat.app.AppCompatActivity;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.ui.MainActivity;
import com.codeorbit.android.ui.common.OrbitProgressView;
import com.google.android.material.button.MaterialButton;
import com.google.android.material.progressindicator.LinearProgressIndicator;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

import java.util.concurrent.Executors;

import retrofit2.Response;

public class OnboardingActivity extends AppCompatActivity {
    private static final String[] TITLES = {
            "Welcome to algeX",
            "Personal Profile",
            "Learning Goals",
            "Experience Level",
            "Preferred Platforms",
            "Daily Study Goal",
            "Roadmap Selection",
            "Schedule Configuration",
            "Launch Your Orbit"
    };

    private int step = 1;
    private TextView tvStepLabel, tvTitle, tvSubtitle;
    private LinearProgressIndicator progress;
    private View profileFields;
    private EditText etFullName, etUsername, etTimezone;
    private MaterialButton btnBack, btnNext;
    private OrbitProgressView loader;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_onboarding);

        step = getIntent().getIntExtra("step", 1);
        tvStepLabel = findViewById(R.id.tvOnbStepLabel);
        tvTitle = findViewById(R.id.tvOnbTitle);
        tvSubtitle = findViewById(R.id.tvOnbSubtitle);
        progress = findViewById(R.id.onbProgress);
        profileFields = findViewById(R.id.onbProfileFields);
        etFullName = findViewById(R.id.etOnbFullName);
        etUsername = findViewById(R.id.etOnbUsername);
        etTimezone = findViewById(R.id.etOnbTimezone);
        btnBack = findViewById(R.id.btnOnbBack);
        btnNext = findViewById(R.id.btnOnbNext);
        loader = findViewById(R.id.onbLoader);

        btnBack.setOnClickListener(v -> {
            if (step > 1) {
                step--;
                renderStep();
            }
        });

        btnNext.setOnClickListener(v -> {
            if (step < 9) {
                savePartialStep(step + 1);
            } else {
                completeOnboarding();
            }
        });

        renderStep();
    }

    private void renderStep() {
        tvStepLabel.setText("STEP " + step + " OF 9");
        progress.setProgress(step);
        tvTitle.setText(TITLES[step - 1]);
        profileFields.setVisibility((step == 2 || step == 8) ? View.VISIBLE : View.GONE);
        btnBack.setEnabled(step > 1);
        btnNext.setText(step == 1 ? "Get Started" : (step == 9 ? "Launch My Orbit" : "Save & Continue"));
    }

    private void savePartialStep(int nextStep) {
        String fullName = etFullName.getText().toString().trim();
        String username = etUsername.getText().toString().trim();
        if (step == 2 && (fullName.isEmpty() || !username.matches("^[a-zA-Z0-9_]{3,30}$"))) {
            Toast.makeText(this, "Enter full name and valid 3-30 char username", Toast.LENGTH_SHORT).show();
            return;
        }
        loader.setVisibility(View.VISIBLE);
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject payload = new JsonObject();
                payload.addProperty("current_step", nextStep);
                if (!fullName.isEmpty()) payload.addProperty("full_name", fullName);
                if (!username.isEmpty()) payload.addProperty("username", username);
                payload.addProperty("timezone", etTimezone.getText().toString().trim().isEmpty()
                        ? "Asia/Dhaka" : etTimezone.getText().toString().trim());
                ApiClient.getApiService(this).saveOnboardingStep(payload).execute();
                runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    step = nextStep;
                    renderStep();
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    step = nextStep;
                    renderStep();
                });
            }
        });
    }

    private void completeOnboarding() {
        String fullName = etFullName.getText().toString().trim();
        String username = etUsername.getText().toString().trim();
        if (fullName.isEmpty() || !username.matches("^[a-zA-Z0-9_]{3,30}$")) {
            step = 2;
            renderStep();
            Toast.makeText(this, "Please confirm Full Name and Username", Toast.LENGTH_SHORT).show();
            return;
        }
        loader.setVisibility(View.VISIBLE);
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject payload = new JsonObject();
                payload.addProperty("full_name", fullName);
                payload.addProperty("username", username);
                payload.addProperty("experience_level", "beginner");
                payload.addProperty("daily_study_goal_minutes", 180);
                payload.addProperty("timezone", etTimezone.getText().toString().trim().isEmpty()
                        ? "Asia/Dhaka" : etTimezone.getText().toString().trim());
                JsonArray goals = new JsonArray();
                goals.add("DSA Fundamentals");
                payload.add("learning_goals", goals);

                Response<JsonObject> resp = ApiClient.getApiService(this).completeOnboarding(payload).execute();
                runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    if (resp.isSuccessful()) {
                        new SecureSessionManager(this).setOnboardingCompletedCache(true);
                        startActivity(new Intent(this, MainActivity.class));
                        finish();
                    } else {
                        Toast.makeText(this, "Error completing onboarding (" + resp.code() + ")", Toast.LENGTH_SHORT).show();
                    }
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    Toast.makeText(this, "Network error completing onboarding", Toast.LENGTH_SHORT).show();
                });
            }
        });
    }
}
