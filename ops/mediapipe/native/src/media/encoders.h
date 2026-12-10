#pragma once

#include <atomic>
#include <map>
#include <mutex>
#include <vector>

#include "media/mediatypes.h"

class ISVCEncoder;
struct OpusEncoder;

namespace mediapipe {

// openh264 baseline at the board TV shape; I420 in, Annex-B access unit out.
class H264Encoder {
public:
  H264Encoder();
  ~H264Encoder();
  H264Encoder(const H264Encoder&) = delete;
  H264Encoder& operator=(const H264Encoder&) = delete;

  // Planes are BOARDTV_WIDTH x BOARDTV_HEIGHT I420, tightly packed.
  // Returns an empty access unit when the encoder skips the frame.
  MediaBytes encode(const uint8_t* i420, MediaClock at, bool forcekeyframe);

private:
  ISVCEncoder* encoder_ = nullptr;
};

// libopus 48 kHz stereo, one 20 ms frame (960 interleaved s16 pairs) per call.
class OpusFrameEncoder {
public:
  OpusFrameEncoder();
  ~OpusFrameEncoder();
  OpusFrameEncoder(const OpusFrameEncoder&) = delete;
  OpusFrameEncoder& operator=(const OpusFrameEncoder&) = delete;

  MediaBytes encode(const int16_t* pcm);

private:
  OpusEncoder* encoder_ = nullptr;
  std::vector<unsigned char> packet_;
};

// Subscriber registry shared by board TV sources; sinks run on the caller's
// (encode) thread outside the lock.
class MediaFanout {
public:
  int subscribe(MediaSink onvideo, MediaSink onaudio);
  // Returns the remaining subscriber count.
  size_t unsubscribe(int id);
  size_t count();
  void requestkeyframe() { keyframe_ = true; }
  bool takekeyframe() { return keyframe_.exchange(false); }
  void sendvideo(const MediaBytes& au, MediaClock at);
  void sendaudio(const MediaBytes& packet, MediaClock at);

private:
  struct Subscriber {
    MediaSink onvideo;
    MediaSink onaudio;
  };

  std::mutex mu_;
  std::map<int, Subscriber> subscribers_;
  int nextid_ = 1;
  std::atomic<bool> keyframe_{false};
};

} // namespace mediapipe
