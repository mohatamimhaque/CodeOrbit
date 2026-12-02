package com.codeorbit.android.ui.roadmap;

import android.os.Bundle;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.fragment.app.Fragment;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.codeorbit.android.R;
import com.codeorbit.android.data.local.CodeOrbitDatabase;
import com.codeorbit.android.data.local.entity.RoadmapDayEntity;
import com.codeorbit.android.ui.common.SimpleCardAdapter;

import java.util.ArrayList;
import java.util.List;

public class RoadmapFragment extends Fragment {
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

        tvTitle.setText("9-Month DSA Roadmap");
        tvSubtitle.setText("270 Days · 144 Topics · Cached Offline in Room");

        SimpleCardAdapter adapter = new SimpleCardAdapter();
        rv.setLayoutManager(new LinearLayoutManager(requireContext()));
        rv.setAdapter(adapter);

        CodeOrbitDatabase.getInstance(requireContext()).dao().observeRoadmapDays()
                .observe(getViewLifecycleOwner(), days -> {
                    List<SimpleCardAdapter.CardRow> rows = new ArrayList<>();
                    if (days != null) {
                        for (RoadmapDayEntity d : days) {
                            rows.add(new SimpleCardAdapter.CardRow(
                                    d.id,
                                    "Day " + String.format("%03d", d.dayNumber) + ": " + d.title,
                                    "Month " + d.monthNumber + " · " + d.dayType.toUpperCase(),
                                    null, null, null, null
                            ));
                        }
                    }
                    adapter.submit(rows);
                });
    }
}
