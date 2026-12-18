package com.velyon.play;

/** Classifies only intentional, predominantly vertical swipes; taps and horizontal gestures stay native. */
final class ShortsSwipe {
    static final int NONE = 0, VERTICAL = 1, HORIZONTAL = 2;
    static int classify(float dx, float dy, float threshold) {
        if (Math.abs(dy) >= threshold && Math.abs(dy) > Math.abs(dx) * 1.25f) return VERTICAL;
        if (Math.abs(dx) >= threshold && Math.abs(dx) > Math.abs(dy)) return HORIZONTAL;
        return NONE;
    }
    static int direction(float dx, float dy, float threshold) {
        return classify(dx, dy, threshold) == VERTICAL ? (dy < 0 ? 1 : -1) : 0;
    }
}
