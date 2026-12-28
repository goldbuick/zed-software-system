#include <doctest/doctest.h>

#include "app/capturegolive.h"

TEST_CASE("golive waits for attached capture and a decoded frame") {
  CHECK_FALSE(mediapipe::broadcastcapturereadytogolive(false, false));
  CHECK_FALSE(mediapipe::broadcastcapturereadytogolive(true, false));
  CHECK_FALSE(mediapipe::broadcastcapturereadytogolive(false, true));
  CHECK(mediapipe::broadcastcapturereadytogolive(true, true));
}

TEST_CASE("golive capture wait times out at the wait budget") {
  CHECK_FALSE(mediapipe::broadcastcapturewaittimedout(
      mediapipe::BROADCAST_CAPTURE_WAIT_MS - 1));
  CHECK(mediapipe::broadcastcapturewaittimedout(
      mediapipe::BROADCAST_CAPTURE_WAIT_MS));
}

TEST_CASE("capture loss stops golive wait or live egress") {
  CHECK_FALSE(mediapipe::broadcastcapturelossshouldstop(true, true, true));
  CHECK_FALSE(mediapipe::broadcastcapturelossshouldstop(false, false, false));
  CHECK(mediapipe::broadcastcapturelossshouldstop(false, true, false));
  CHECK(mediapipe::broadcastcapturelossshouldstop(false, false, true));
  CHECK(mediapipe::BROADCAST_CAPTURE_LOSS_MS == 3000);
}
