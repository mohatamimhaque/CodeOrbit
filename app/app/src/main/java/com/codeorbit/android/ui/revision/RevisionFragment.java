package com.codeorbit.android.ui.revision;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.codeorbit.android.R;
import com.codeorbit.android.core.network.ApiClient;
import com.codeorbit.android.ui.common.OrbitProgressView;
import com.codeorbit.android.ui.common.SimpleCardAdapter;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Executors;

import retrofit2.Response;

public class RevisionFragment extends Fragment {
    private SimpleCardAdapter adapter;
    private OrbitProgressView loader;

    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_list_screen, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        TextView tvTitle = view.findViewById(R.id.tvHeaderTitle);
        TextView tvSubtitle = view.findViewById(R.id.tvHeaderSubtitle);
        loader = view.findViewById(R.id.screenLoader);
        RecyclerView rv = view.findViewById(R.id.recyclerList);

        tvTitle.setText("Spaced Revision Queue");
        tvSubtitle.setText("1, 3, 7, 14, 30 day retention schedule");

        adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);
        loadRevisions();
    }

    private void loadRevisions() {
        loader.setVisibility(View.VISIBLE);
        Executors.newSingleThreadExecutor().execute(() -> {
            List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
            try {
                Response<JsonObject> resp = ApiClient.getApiService(requireContext()).listRevisions("due_today").execute();
                if (resp.isSuccessful() && resp.body() != null && resp.body().has("revisions")) {
                    for (JsonElement el : resp.body().getAsJsonArray("revisions")) {
                        JsonObject r = el.getAsJsonObject();
                        String rid = r.get("id").getAsString();
                        rows.add(new SimpleCardAdapter.CardRow(
                                rid,
                                r.get("problem_title").getAsString(),
                                "Interval " + r.get("interval_days").getAsInt() + "d · Due " + r.get("due_date").getAsString(),
                                "Complete",
                                () -> completeRevision(rid),
                                null, null
                        ));
                    }
                }
            } catch (Exception ignored) {}

            if (isAdded()) {
                requireActivity().runOnUiThread(() -> {
                    loader.setVisibility(View.GONE);
                    adapter.submit(rows);
                });
            }
        });
    }

    private void completeRevision(String revisionId) {
        Executors.newSingleThreadExecutor().execute(() -> {
            try {
                JsonObject body = new JsonObject();
                body.addProperty("status", "completed");
                ApiClient.getApiService(requireContext()).updateRevision(revisionId, body).execute();
                if (isAdded()) {
                    requireActivity().runOnUiThread(() -> {
                        Toast.makeText(requireContext(), "Revision completed!", Toast.LENGTH_SHORT).show();
                        loadRevisions();
                    });
                }
            } catch (Exception ignored) {}
        });
    }
}
