package com.velyon.play;
public class ShortsSwipeTest {
    public static void main(String[] args) {
        check(ShortsSwipe.direction(2, -180, 42) == 1, "swipe up advances");
        check(ShortsSwipe.direction(-12, 180, 42) == -1, "swipe down returns");
        check(ShortsSwipe.classify(2, 3, 42) == ShortsSwipe.NONE, "tap stays with player");
        check(ShortsSwipe.classify(120, 12, 42) == ShortsSwipe.HORIZONTAL, "horizontal gesture stays with player");
        check(ShortsSwipe.direction(50, -55, 42) == 0, "ambiguous diagonal does not change clip");
        check(ShortsSwipe.direction(2, -41, 42) == 0, "short movement does not change clip");
  check(LiveSwipe.direction(-150,5,64,200)==1,"left advances");
  check(LiveSwipe.direction(150,-5,64,200)==-1,"right returns");
  check(LiveSwipe.direction(5,5,64,100)==0,"tap ignored");
  check(LiveSwipe.direction(50,3,64,200)==0,"short drag ignored");
  check(LiveSwipe.direction(100,90,64,250)==0,"diagonal ignored");
  check(LiveSwipe.direction(10,150,64,200)==0,"vertical ignored");
  check(LiveSwipe.direction(-150,0,64,901)==0,"slow drag ignored");
        System.out.println("ShortsSwipe and LiveSwipe: 13 checks passed");
    }
    private static void check(boolean result, String label) {
        if (!result) throw new AssertionError(label);
    }
}
