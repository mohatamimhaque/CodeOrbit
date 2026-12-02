package com.codeorbit.android.ui.profile;

import android.content.Intent;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatDelegate;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.codeorbit.android.R;
import com.codeorbit.android.core.auth.SecureSessionManager;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.ui.auth.EmailOtpActivity;
import com.codeorbit.android.ui.common.SimpleCardAdapter;
import com.google.android.material.button.MaterialButton;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;

public class ProfileFragment extends Fragment {
    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_list_screen, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        SecureSessionManager session = new SecureSessionManager(requireContext());
        TextView tvTitle = view.findViewById(R.id.tvHeaderTitle);
        TextView tvSubtitle = view.findViewById(R.id.tvHeaderSubtitle);
        MaterialButton btnTheme = view.findViewById(R.id.btnHeaderAction);
        MaterialButton btnLogout = view.findViewById(R.id.btnSecondaryAction);
        RecyclerView rv = view.findViewById(R.id.recyclerList);

        tvTitle.setText("Profile & Settings");
        tvSubtitle.setText(session.getUserEmail() != null ? session.getUserEmail() : "Signed in");

        btnTheme.setVisibility(View.VISIBLE);
        btnTheme.setText("dark".equals(session.getTheme()) ? "Light Theme" : "Dark Theme");
        btnTheme.setOnClickListener(v -> {
            String next = "dark".equals(session.getTheme()) ? "light" : "dark";
            session.setTheme(next);
            AppCompatDelegate.setDefaultNightMode(
                    "light".equals(next) ? AppCompatDelegate.MODE_NIGHT_NO : AppCompatDelegate.MODE_NIGHT_YES
            );
        });

        btnLogout.setVisibility(View.VISIBLE);
        btnLogout.setText("Sign Out");
        btnLogout.setOnClickListener(v -> {
            session.clearSession();
            Executors.newSingleThreadExecutor().execute(() ->
                    CodeOrbitDatabase.getInstance(requireContext()).dao().clearProfile());
            startActivity(new Intent(requireContext(), EmailOtpActivity.class));
            requireActivity().finish();
        });

        SimpleCardAdapter adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);

        CodeOrbitDatabase.getInstance(requireContext()).dao().observePendingSyncCount()
                .observe(getViewLifecycleOwner(), count -> {
                    List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
                    rows.add(new SimpleCardAdapter.CardRow(
                            "sync",
                            "Offline Sync Queue",
                            (count != null ? count : 0) + " pending local change(s) waiting for sync",
                            null, null, null, null
                    ));
                    rows.add(new SimpleCardAdapter.CardRow(
                            "auth",
                            "Authentication Method",
                            "Passwordless 8-Digit Email OTP (Supabase Auth)",
                            null, null, null, null
                    ));
                    adapter.submit(rows);
                });
    }
}
