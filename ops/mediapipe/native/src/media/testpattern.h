#pragma once

#include <atomic>
#include <chrono>
#include <cstdint>
#include <functional>
#include <map>
#include <mutex>
#include <thread>
#include <vector>

namespace mediapipe {

// Board TV encode shape (plan phase 2b): 640x420 @ 30 fps, ~3000 kbps.
const int BOARDTV_WIDTH = 640;
const int BOARDTV_HEIGHT = 420;
const int BOARDTV_FPS = 30;
const int BOARDTV_BITRATE_BPS = 3000000;
const int OPUS_RATE = 48000;
const int OPUS_CHANNELS = 2;
const int OPUS_FRAME_SAMPLES = 960;

using MediaBytes = std::vector<uint8_t>;
using MediaClock = std::chrono::duration<double>;

// One encoder pair fanned out to every subscriber (board TV calls).
// Video = Annex-B H264 access units; audio = 20 ms opus packets.
class TestPatternSource {
public:
  using OnVideo = std::function<void(const MediaBytes&, MediaClock)>;
  using OnAudio = std::function<void(const MediaBytes&, MediaClock)>;

  TestPatternSource();
  ~TestPatternSource();

  int subscribe(OnVideo onvideo, OnAudio onaudio);
  void unsubscribe(int id);
  void requestkeyframe();

private:
  struct Subscriber {
    OnVideo onvideo;
    OnAudio onaudio;
  };

  void videoloop();
  void audioloop();
  void ensurerunning();

  std::mutex mu_;
  std::map<int, Subscriber> subscribers_;
  int nextid_ = 1;
  std::atomic<bool> stop_{false};
  std::atomic<bool> keyframe_{false};
  bool running_ = false;
  std::chrono::steady_clock::time_point epoch_;
  std::thread video_;
  std::thread audio_;
};

} // namespace mediapipe
