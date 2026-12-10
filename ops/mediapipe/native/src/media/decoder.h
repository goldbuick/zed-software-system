#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace mediapipe {

struct RgbaImage {
  int width = 0;
  int height = 0;
  std::vector<uint8_t> rgba;
};

struct DecodedVideoFrame {
  // Seconds on the container timeline (format start_time subtracted).
  double pts = 0;
  RgbaImage image;
};

// Decodes one still image (jpg / png / webp artwork) to RGBA. Throws.
RgbaImage decodeimage(const std::string& path);

// libav demux + decode on its own thread (D4: LGPL, decode only).
// Video frames come out contain-fit inside fitwidth x fitheight as RGBA
// (nearest scaling, like the canvas drawImage it replaces); audio comes out
// as 48 kHz interleaved stereo float. The consumer owns the clock.
class MediaDecoder {
public:
  // Throws std::runtime_error with an operator-readable reason.
  MediaDecoder(const std::string& path, bool wantvideo, int fitwidth,
               int fitheight);
  ~MediaDecoder();
  MediaDecoder(const MediaDecoder&) = delete;
  MediaDecoder& operator=(const MediaDecoder&) = delete;

  bool hasvideo() const { return videostream_ >= 0; }
  bool hasaudio() const { return audiostream_ >= 0; }
  // Seconds, or <= 0 when the container does not say.
  double duration() const { return duration_; }

  // Interleaved stereo frames copied into out; returns frames written.
  size_t readaudio(float* out, size_t frames);
  // Newest frame with pts <= clock (older ones are dropped), or null when the
  // next frame is still in the future.
  std::shared_ptr<DecodedVideoFrame> videoat(double clock);
  // Decode thread hit end of input (or failed) and every queue is empty.
  bool drained();
  // Non-empty once the decode thread stopped on an error.
  std::string error();

private:
  struct State;

  void decodeloop();
  bool wantmore();

  std::unique_ptr<State> state_;
  int videostream_ = -1;
  int audiostream_ = -1;
  double duration_ = 0;
  int fitwidth_ = 0;
  int fitheight_ = 0;

  std::mutex mu_;
  std::condition_variable cv_;
  std::deque<float> audio_;
  std::deque<std::shared_ptr<DecodedVideoFrame>> video_;
  bool eof_ = false;
  std::string error_;
  std::atomic<bool> stop_{false};
  std::thread thread_;
};

} // namespace mediapipe
