package com.codeorbit.android.ui.common;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.util.AttributeSet;
import android.view.View;
import android.view.animation.LinearInterpolator;

import androidx.annotation.Nullable;

public class OrbitProgressView extends View {
    private final Paint trackPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint arcPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint dotPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF arcBounds = new RectF();
    private float angle = 0f;
    private ValueAnimator animator;

    public OrbitProgressView(Context context) {
        super(context);
        init();
    }

    public OrbitProgressView(Context context, @Nullable AttributeSet attrs) {
        super(context, attrs);
        init();
    }

    public OrbitProgressView(Context context, @Nullable AttributeSet attrs, int defStyleAttr) {
        super(context, attrs, defStyleAttr);
        init();
    }

    private void init() {
        trackPaint.setStyle(Paint.Style.STROKE);
        trackPaint.setStrokeWidth(7f);
        trackPaint.setColor(0x337867F5);

        arcPaint.setStyle(Paint.Style.STROKE);
        arcPaint.setStrokeWidth(7f);
        arcPaint.setStrokeCap(Paint.Cap.ROUND);
        arcPaint.setColor(0xFF7867F5);

        dotPaint.setStyle(Paint.Style.FILL);
        dotPaint.setColor(0xFF22C7B8);

        animator = ValueAnimator.ofFloat(0f, 360f);
        animator.setDuration(1150);
        animator.setRepeatCount(ValueAnimator.INFINITE);
        animator.setInterpolator(new LinearInterpolator());
        animator.addUpdateListener(a -> {
            angle = (float) a.getAnimatedValue();
            invalidate();
        });
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (animator != null && !animator.isRunning() && getVisibility() == VISIBLE) {
            animator.start();
        }
    }

    @Override
    protected void onDetachedFromWindow() {
        if (animator != null) animator.cancel();
        super.onDetachedFromWindow();
    }

    @Override
    public void setVisibility(int visibility) {
        super.setVisibility(visibility);
        if (animator == null) return;
        if (visibility == VISIBLE && isAttachedToWindow() && !animator.isRunning()) {
            animator.start();
        } else if (visibility != VISIBLE && animator.isRunning()) {
            animator.cancel();
        }
    }

    @Override
    protected void onDraw(Canvas canvas) {
        super.onDraw(canvas);
        float size = Math.min(getWidth(), getHeight());
        float pad = size * 0.16f;
        arcBounds.set(pad, pad, size - pad, size - pad);
        float radius = (size - 2 * pad) / 2f;
        float cx = size / 2f;
        float cy = size / 2f;

        canvas.drawCircle(cx, cy, radius, trackPaint);
        canvas.drawArc(arcBounds, angle - 90f, 110f, false, arcPaint);

        double rad = Math.toRadians(angle + 20.0);
        float dotX = cx + (float) (radius * Math.cos(rad));
        float dotY = cy + (float) (radius * Math.sin(rad));
        canvas.drawCircle(dotX, dotY, Math.max(5f, size * 0.08f), dotPaint);
    }
}
