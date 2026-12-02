package com.codeorbit.android.ui.auth;

import android.content.Intent;
import android.graphics.Typeface;
import android.os.Bundle;
import android.os.CountDownTimer;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Patterns;
import android.view.Gravity;
import android.view.View;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.ui.MainActivity;
import com.codeorbit.android.ui.common.OrbitProgressView;
import com.codeorbit.android.ui.onboarding.OnboardingActivity;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;

import retrofit2.Response;

public class EmailOtpActivity extends AppCompatActivity {
    private EditText etEmail, etOtpCode;
    private View layoutEmailStep, layoutOtpStep;
    private TextView tvErrorBanner, tvDestEmail, tvResendOtp;
    private OrbitProgressView otpLoader;
    private final List<TextView> otpCells = new ArrayList<>();
    private CountDownTimer cooldownTimer;
    private boolean canResend = false;
    private String currentEmail = "";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_email_otp);

        etEmail = findViewById(R.id.etEmail);
        etOtpCode = findViewById(R.id.etOtpCode);
        layoutEmailStep = findViewById(R.id.layoutEmailStep);
        layoutOtpStep = findViewById(R.id.layoutOtpStep);
        tvErrorBanner = findViewById(R.id.tvErrorBanner);
        tvDestEmail = findViewById(R.id.tvDestEmail);
        tvResendOtp = findViewById(R.id.tvResendOtp);
        otpLoader = findViewById(R.id.otpLoader);

        buildEightOtpCells(findViewById(R.id.otpCellsContainer));

        findViewById(R.id.btnSendOtp).setOnClickListener(v -> sendOtp());
        findViewById(R.id.btnVerifyOtp).setOnClickListener(v -> verifyOtp());
        findViewById(R.id.tvChangeEmail).setOnClickListener(v -> {
            layoutOtpStep.setVisibility(View.GONE);
            layoutEmailStep.setVisibility(View.VISIBLE);
            etOtpCode.setText("");
            tvErrorBanner.setVisibility(View.GONE);
        });
        tvResendOtp.setOnClickListener(v -> {
            if (canResend) sendOtp();
        });

        etOtpCode.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {
                renderCells(s.toString());
            }

            @Override
            public void afterTextChanged(Editable s) {}
        });
    }

    private void buildEightOtpCells(LinearLayout container) {
        container.removeAllViews();
        otpCells.clear();
        for (int i = 0; i < 8; i++) {
            TextView cell = new TextView(this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.MATCH_PARENT, 1f);
            lp.setMargins(4, 0, 4, 0);
            cell.setLayoutParams(lp);
            cell.setGravity(Gravity.CENTER);
            cell.setTextSize(18f);
            cell.setTypeface(Typeface.MONOSPACE, Typeface.BOLD);
            cell.setTextColor(ContextCompat.getColor(this, R.color.co_text_main));
            cell.setBackgroundColor(ContextCompat.getColor(this, R.color.co_surface));
            container.addView(cell);
            otpCells.add(cell);
        }
    }

    private void renderCells(String code) {
        for (int i = 0; i < 8; i++) {
            otpCells.get(i).setText(i < code.length() ? String.valueOf(code.charAt(i)) : "");
        }
    }

    private void sendOtp() {
        String email = etEmail.getText().toString().trim();
        if (!Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
            showError("Enter a valid email address.");
            return;
        }
        currentEmail = email;
        setLoading(true);

        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject body = new JsonObject();
                body.addProperty("email", email);
                body.addProperty("create_user", true);
                Response<JsonObject> resp = ApiClient.getSupabaseAuthApi(this).requestEmailOtp(body).execute();
                runOnUiThread(() -> {
                    setLoading(false);
                    if (resp.isSuccessful()) {
                        tvErrorBanner.setVisibility(View.GONE);
                        layoutEmailStep.setVisibility(View.GONE);
                        layoutOtpStep.setVisibility(View.VISIBLE);
                        tvDestEmail.setText("8-digit code sent to " + email);
                        startCooldown();
                    } else {
                        showError("Unable to send OTP (" + resp.code() + "). Try again shortly.");
                    }
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    setLoading(false);
                    showError("Network error while requesting 8-digit OTP.");
                });
            }
        });
    }

    private void verifyOtp() {
        String code = etOtpCode.getText().toString().trim();
        if (!code.matches("^\\d{8}$")) {
            showError("Verification code must be exactly 8 numeric digits.");
            return;
        }
        setLoading(true);

        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject body = new JsonObject();
                body.addProperty("email", currentEmail);
                body.addProperty("token", code);
                body.addProperty("type", "email");

                Response<JsonObject> resp = ApiClient.getSupabaseAuthApi(this).verifyEmailOtp(body).execute();
                if (resp.isSuccessful() && resp.body() != null && resp.body().has("access_token")) {
                    JsonObject auth = resp.body();
                    String accessToken = auth.get("access_token").getAsString();
                    String refreshToken = auth.has("refresh_token") ? auth.get("refresh_token").getAsString() : "";
                    String userId = auth.getAsJsonObject("user").get("id").getAsString();

                    SecureSessionManager session = new SecureSessionManager(this);
                    session.saveSession(accessToken, refreshToken, userId, currentEmail);

                    Response<JsonObject> onbResp = ApiClient.getApiService(this).getOnboardingStatus().execute();
                    boolean completed = onbResp.isSuccessful() && onbResp.body() != null
                            && onbResp.body().get("onboarding_completed").getAsBoolean();
                    int step = (onbResp.isSuccessful() && onbResp.body() != null && onbResp.body().has("onboarding_current_step"))
                            ? onbResp.body().get("onboarding_current_step").getAsInt()
                            : 1;
                    session.setOnboardingCompletedCache(completed);

                    runOnUiThread(() -> {
                        setLoading(false);
                        Intent next = completed
                                ? new Intent(this, MainActivity.class)
                                : new Intent(this, OnboardingActivity.class).putExtra("step", step);
                        startActivity(next);
                        finish();
                    });
                } else {
                    runOnUiThread(() -> {
                        setLoading(false);
                        showError("Invalid or expired 8-digit code.");
                    });
                }
            } catch (Exception e) {
                runOnUiThread(() -> {
                    setLoading(false);
                    showError("Network error while verifying OTP.");
                });
            }
        });
    }

    private void startCooldown() {
        canResend = false;
        if (cooldownTimer != null) cooldownTimer.cancel();
        cooldownTimer = new CountDownTimer(60000, 1000) {
            @Override
            public void onTick(long millisUntilFinished) {
                tvResendOtp.setText("Resend in " + (millisUntilFinished / 1000) + "s");
            }

            @Override
            public void onFinish() {
                canResend = true;
                tvResendOtp.setText("Resend 8-Digit Code");
            }
        }.start();
    }

    private void setLoading(boolean loading) {
        otpLoader.setVisibility(loading ? View.VISIBLE : View.GONE);
        findViewById(R.id.btnSendOtp).setEnabled(!loading);
        findViewById(R.id.btnVerifyOtp).setEnabled(!loading);
    }

    private void showError(String msg) {
        tvErrorBanner.setText(msg);
        tvErrorBanner.setVisibility(View.VISIBLE);
    }

    @Override
    protected void onDestroy() {
        if (cooldownTimer != null) cooldownTimer.cancel();
        super.onDestroy();
    }
}
