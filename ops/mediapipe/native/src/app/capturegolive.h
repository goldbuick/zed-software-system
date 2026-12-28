#pragma once

namespace mediapipe {

const int BROADCAST_CAPTURE_WAIT_MS = 8000;
const int BROADCAST_CAPTURE_POLL_MS = 100;
const int BROADCAST_CAPTURE_LOSS_MS = 3000;

inline bool broadcastcapturereadytogolive(bool attached, bool hasframe) {
  return attached && hasframe;
}

inline bool broadcastcapturewaittimedout(int elapsedms) {
  return elapsedms >= BROADCAST_CAPTURE_WAIT_MS;
}

inline bool broadcastcapturelossshouldstop(bool attached, bool golivewaiting,
                                           bool streaming) {
  return !attached && (golivewaiting || streaming);
}

} // namespace mediapipe
