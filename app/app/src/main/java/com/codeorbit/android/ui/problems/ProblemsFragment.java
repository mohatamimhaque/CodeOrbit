package com.codeorbit.android.ui.problems;

import android.app.AlertDialog;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;
import androidx.work.Constraints;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import com.codeorbit.android.R;
import com.codeorbit.android.core.sync.SyncWorker;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.dao.CodeOrbitDao;
import com.codeorbit.android.data.local.entity.ProblemEntity;
import com.codeorbit.android.data.local.entity.ProblemNoteEntity;
import com.codeorbit.android.data.local.entity.SyncQueueItem;
import com.codeorbit.android.ui.common.SimpleCardAdapter;
import com.google.gson.JsonObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;

public class ProblemsFragment extends Fragment {
    @Nullable
    @Override
    public View onCreateView(@NonNull LayoutInflater inflater, @Nullable ViewGroup container, @Nullable Bundle savedInstanceState) {
        return inflater.inflate(R.layout.fragment_list_screen, container, false);
    }

    @Override
    public void onViewCreated(@NonNull View view, @Nullable Bundle savedInstanceState) {
        TextView tvTitle = view.findViewById(R.id.tvHeaderTitle);
        TextView tvSubtitle = view.findViewById(R.id.tvHeaderSubtitle);
        RecyclerView rv = view.findViewById(R.id.recyclerList);

        tvTitle.setText("Practice Problems");
        tvSubtitle.setText("Offline-ready catalogue · Tap to mark solved or add notes");

        SimpleCardAdapter adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);

        CodeOrbitDatabase.getInstance(requireContext()).dao().observeProblems()
                .observe(getViewLifecycleOwner(), probs -> {
                    List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
                    if (probs != null) {
                        for (ProblemEntity p : probs) {
                            rows.add(new SimpleCardAdapter.CardRow(
                                    p.id,
                                    "#" + String.format("%03d", p.problemSerial) + " " + p.title,
                                    p.platform.toUpperCase() + " " + p.externalProblemId + " · " + p.difficulty + " · " + p.userStatus,
                                    "solved".equals(p.userStatus) ? "Open" : "Mark Solved",
                                    () -> {
                                        if ("solved".equals(p.userStatus)) {
                                            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(p.url)));
                                        } else {
                                            markProblemSolvedOffline(p);
                                        }
                                    },
                                    "Add Note",
                                    () -> showAddNoteDialog(p)
                            ));
                        }
                    }
                    adapter.submit(rows);
                });
    }

    private void markProblemSolvedOffline(ProblemEntity p) {
        Executors.newSingleThreadExecutor().execute(() -> {
            CodeOrbitDao dao = CodeOrbitDatabase.getInstance(requireContext()).dao();
            dao.updateProblemStatusLocal(p.id, "solved");

            JsonObject payload = new JsonObject();
            payload.addProperty("problem_id", p.id);
            payload.addProperty("status", "solved");

            SyncQueueItem q = new SyncQueueItem();
            q.entityType = "problem_progress";
            q.entityId = p.id;
            q.operation = "upsert";
            q.baseSyncVersion = p.syncVersion;
            q.payloadJson = payload.toString();
            dao.enqueueSync(q);

            enqueueSync();
        });
        Toast.makeText(requireContext(), "Marked solved (queued for sync)", Toast.LENGTH_SHORT).show();
    }

    private void showAddNoteDialog(ProblemEntity p) {
        EditText input = new EditText(requireContext());
        input.setHint("Write Markdown observation or complexity note...");
        new AlertDialog.Builder(requireContext())
                .setTitle("Note: " + p.title)
                .setView(input)
                .setPositiveButton("Save", (d, w) -> {
                    String text = input.getText().toString().trim();
                    if (text.isEmpty()) return;
                    Executors.newSingleThreadExecutor().execute(() -> {
                        String noteId = UUID.randomUUID().toString();
                        ProblemNoteEntity note = new ProblemNoteEntity();
                        note.id = noteId;
                        note.problemId = p.id;
                        note.category = "key_observation";
                        note.contentMarkdown = text;
                        note.isDirty = true;

                        CodeOrbitDao dao = CodeOrbitDatabase.getInstance(requireContext()).dao();
                        dao.upsertNotes(Collections.singletonList(note));

                        JsonObject payload = new JsonObject();
                        payload.addProperty("problem_id", p.id);
                        payload.addProperty("category", "key_observation");
                        payload.addProperty("content_markdown", text);

                        SyncQueueItem q = new SyncQueueItem();
                        q.entityType = "problem_note";
                        q.entityId = noteId;
                        q.operation = "upsert";
                        q.baseSyncVersion = 0;
                        q.payloadJson = payload.toString();
                        dao.enqueueSync(q);
                        enqueueSync();
                    });
                    Toast.makeText(requireContext(), "Note saved offline & queued", Toast.LENGTH_SHORT).show();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    private void enqueueSync() {
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(SyncWorker.class)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build();
        WorkManager.getInstance(requireContext()).enqueue(req);
    }
}
