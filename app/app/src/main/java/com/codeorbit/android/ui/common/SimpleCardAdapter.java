package com.codeorbit.android.ui.common;

import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;

import androidx.annotation.NonNull;
import androidx.recyclerview.widget.RecyclerView;

import com.codeorbit.android.R;
import com.google.android.material.button.MaterialButton;

import java.util.ArrayList;
import java.util.List;

public class SimpleCardAdapter extends RecyclerView.Adapter<SimpleCardAdapter.VH> {
    public static class CardRow {
        public final String id;
        public final String title;
        public final String meta;
        public final String primaryLabel;
        public final Runnable onPrimary;
        public final String secondaryLabel;
        public final Runnable onSecondary;

        public CardRow(String id, String title, String meta,
                       String primaryLabel, Runnable onPrimary,
                       String secondaryLabel, Runnable onSecondary) {
            this.id = id;
            this.title = title;
            this.meta = meta;
            this.primaryLabel = primaryLabel;
            this.onPrimary = onPrimary;
            this.secondaryLabel = secondaryLabel;
            this.onSecondary = onSecondary;
        }
    }

    private final List<CardRow> items = new ArrayList<>();

    public void submit(List<CardRow> rows) {
        items.clear();
        if (rows != null) items.addAll(rows);
        notifyDataSetChanged();
    }

    @NonNull
    @Override
    public VH onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
        View v = LayoutInflater.from(parent.getContext()).inflate(R.layout.item_simple_card, parent, false);
        return new VH(v);
    }

    @Override
    public void onBindViewHolder(@NonNull VH h, int position) {
        CardRow r = items.get(position);
        h.tvTitle.setText(r.title);
        h.tvMeta.setText(r.meta);

        if (r.primaryLabel != null && r.onPrimary != null) {
            h.btnPrimary.setVisibility(View.VISIBLE);
            h.btnPrimary.setText(r.primaryLabel);
            h.btnPrimary.setOnClickListener(v -> r.onPrimary.run());
        } else {
            h.btnPrimary.setVisibility(View.GONE);
        }

        if (r.secondaryLabel != null && r.onSecondary != null) {
            h.btnSecondary.setVisibility(View.VISIBLE);
            h.btnSecondary.setText(r.secondaryLabel);
            h.btnSecondary.setOnClickListener(v -> r.onSecondary.run());
        } else {
            h.btnSecondary.setVisibility(View.GONE);
        }
    }

    @Override
    public int getItemCount() {
        return items.size();
    }

    static class VH extends RecyclerView.ViewHolder {
        final TextView tvTitle, tvMeta;
        final MaterialButton btnPrimary, btnSecondary;

        VH(@NonNull View itemView) {
            super(itemView);
            tvTitle = itemView.findViewById(R.id.tvRowTitle);
            tvMeta = itemView.findViewById(R.id.tvRowMeta);
            btnPrimary = itemView.findViewById(R.id.btnRowPrimary);
            btnSecondary = itemView.findViewById(R.id.btnRowSecondary);
        }
    }
}
