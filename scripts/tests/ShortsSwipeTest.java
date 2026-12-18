package com.velyon.play;
public class ShortsSwipeTest {
    public static void main(String[] args) {
        check(ShortsSwipe.direction(2, -180, 42) == 1, "swipe up advances");
        check(ShortsSwipe.direction(-12, 180, 42) == -1, "swipe down returns");
        check(ShortsSwipe.classify(2, 3, 42) == ShortsSwipe.NONE, "tap stays with player");
        check(ShortsSwipe.classify(120, 12, 42) == ShortsSwipe.HORIZONTAL, "horizontal gesture stays with player");
        check(ShortsSwipe.direction(50, -55, 42) == 0, "ambiguous diagonal does not change clip");
        check(ShortsSwipe.direction(2, -41, 42) == 0, "short movement does not change clip");
        System.out.println("ShortsSwipe: 6 checks passed");
    }
    private static void check(boolean result, String label) {
        if (!result) throw new AssertionError(label);
    }
}
