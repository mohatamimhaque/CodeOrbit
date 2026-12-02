package com.codeorbit.android.ui.splash;

import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.splashscreen.SplashScreen;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.entity.UserProfileEntity;
import com.codeorbit.android.ui.MainActivity;
import com.codeorbit.android.ui.auth.EmailOtpActivity;
import com.codeorbit.android.ui.onboarding.OnboardingActivity;
import com.google.gson.JsonObject;

import java.util.concurrent.Executors;

import retrofit2.Response;

public class SplashActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_splash);

        new Handler(Looper.getMainLooper()).postDelayed(this::routeUser, 700);
    }

    private void routeUser() {
        SecureSessionManager session = new SecureSessionManager(this);
        if (!session.isLoggedIn()) {
            startActivity(new Intent(this, EmailOtpActivity.class));
            finish();
            return;
        }

        Executors.newSingleThreadExecutor().execute(() -> {
            boolean onboardingDone = session.getOnboardingCompletedCache();
            int currentStep = 1;
            try {
                Response<JsonObject> resp = ApiClient.getApiService(this).getOnboardingStatus().execute();
                if (resp.isSuccessful() && resp.body() != null) {
                    onboardingDone = resp.body().get("onboarding_completed").getAsBoolean();
                    currentStep = resp.body().has("onboarding_current_step")
                            ? resp.body().get("onboarding_current_step").getAsInt()
                            : 1;
                    session.setOnboardingCompletedCache(onboardingDone);

                    UserProfileEntity p = new UserProfileEntity();
                    p.id = session.getUserId();
                    p.email = session.getUserEmail();
                    p.onboardingCompleted = onboardingDone;
                    p.onboardingCurrentStep = currentStep;
                    CodeOrbitDatabase.getInstance(this).dao().upsertProfile(p);
                } else {
                    UserProfileEntity cached = CodeOrbitDatabase.getInstance(this).dao().getProfileSync();
                    if (cached != null) {
                        onboardingDone = cached.onboardingCompleted;
                        currentStep = cached.onboardingCurrentStep;
                    }
                }
            } catch (Exception offlineEx) {
                UserProfileEntity cached = CodeOrbitDatabase.getInstance(this).dao().getProfileSync();
                if (cached != null) {
                    onboardingDone = cached.onboardingCompleted;
                    currentStep = cached.onboardingCurrentStep;
                }
            }

            final boolean goDashboard = onboardingDone;
            final int resumeStep = currentStep;
            runOnUiThread(() -> {
                Intent next = goDashboard
                        ? new Intent(this, MainActivity.class)
                        : new Intent(this, OnboardingActivity.class).putExtra("step", resumeStep);
                startActivity(next);
                finish();
            });
        });
    }
}
