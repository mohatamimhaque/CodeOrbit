package com.codeorbit.android.ui.home;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.navigation.Navigation;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.codeorbit.android.R;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.ui.common.OrbitProgressView;
import com.codeorbit.android.ui.common.SimpleCardAdapter;
import com.google.android.material.button.MaterialButton;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;

import retrofit2.Response;

public class HomeFragment extends Fragment {
    private SimpleCardAdapter adapter;
    private OrbitProgressView loader;
    private TextView tvTitle, tvSubtitle;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_list_screen, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        tvTitle = view.findViewById(R.id.tvHeaderTitle);
        tvSubtitle = view.findViewById(R.id.tvHeaderSubtitle);
        loader = view.findViewById(R.id.screenLoader);
        MaterialButton btnContests = view.findViewById(R.id.btnHeaderAction);
        RecyclerView rv = view.findViewById(R.id.recyclerList);

        tvTitle.setText("Today's Orbit");
        tvSubtitle.setText("Daily tasks, resources & streak");
        btnContests.setVisibility(View.VISIBLE);
        btnContests.setText("Contests");
        btnContests.setOnClickListener(v ->
                Navigation.findNavController(v).navigate(R.id.contestsFragment));

        adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);

        loadToday();
    }

    private void loadToday() {
        loader.setVisibility(View.VISIBLE);
        Executors.newSingleThreadExecutor().execute(() -> {
            List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
            String sub = "Offline / cached view";
            try {
                Response<JsonObject> resp = ApiClient.getApiService(requireContext()).getTodayDashboard().execute();
                if (resp.isSuccessful() && resp.body() != null) {
                    JsonObject body = resp.body();
                    if (body.has("current_day") && !body.get("current_day").isJsonNull()) {
                        JsonObject day = body.getAsJsonObject("current_day");
                        sub = "Day " + day.get("day_number").getAsInt() + ": " + day.get("title").getAsString();
                    }
                    if (body.has("tasks") && body.get("tasks").isJsonArray()) {
                        for (JsonElement el : body.getAsJsonArray("tasks")) {
                            JsonObject t = el.getAsJsonObject();
                            String tid = t.get("id").getAsString();
                            String status = t.get("user_status").getAsString();
                            rows.add(new SimpleCardAdapter.CardRow(
                                    tid,
                                    t.get("title").getAsString(),
                                    t.get("task_type").getAsString().toUpperCase() + " · " + status,
                                    null, null, null, null
                            ));
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            final String finalSub = sub;
            if (isAdded()) {
                requireActivity().runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    tvSubtitle.setText(finalSub);
                    adapter.submit(rows);
                });
            }
        });
    }
}
