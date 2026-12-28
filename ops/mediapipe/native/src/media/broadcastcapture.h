#pragma once

#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "media/mediatypes.h"

struct AVFrame;

namespace mediapipe {

// metadata.audiotracks roles (zss/feature/mediapipe/protocol.ts).
const char* const AUDIO_TRACK_SYNTH = "synth";
const char* const AUDIO_TRACK_BOARDTV = "boardtv";

// pcmaudio.ts float32tos16le for one sample (clamp, JS Math.round).
int16_t pcmfloattos16(float sample);

// Cafe broadcast call -> egress inputs. Port of app.ts cafecapturevideo +
// compositor.ts draw (black 1280x720, contain-fit) and audiobuses.ts
// (live = synth + board TV, VOD = synth only).
class BroadcastCapture : public BroadcastSink {
public:
  // Called on the decode thread; the owner hops to the Loop for the PLI.
  using KeyframeRequest = std::function<void(const std::string&)>;

  explicit BroadcastCapture(KeyframeRequest onkeyframe);
  ~BroadcastCapture() override;
  BroadcastCapture(const BroadcastCapture&) = delete;
  BroadcastCapture& operator=(const BroadcastCapture&) = delete;

  // Loop thread. roles[i] is the role of the i-th audio m-line.
  void attach(const std::string& connectionid,
              const std::vector<std::string>& roles);
  void detach(const std::string& connectionid);

  void onbroadcastvideo(const std::string& connectionid, const uint8_t* data,
                        size_t size) override;
  void onbroadcastvideoloss(const std::string& connectionid) override;
  void onbroadcastaudio(const std::string& connectionid, int index,
                        const uint8_t* data, size_t size) override;

  // True after the attached call has decoded a frame.
  bool hasframe() const;

  // Egress pump threads. YUV420 BROADCAST_WIDTH x BROADCAST_HEIGHT; limited
  // black until the call decodes a frame.
  std::shared_ptr<const MediaBytes> composeframe();
  // Interleaved stereo 48 kHz s16, `frames` per bus; silence when idle.
  // vod may be null (classic single-track egress).
  void mixaudio(int16_t* live, int16_t* vod, size_t frames);

private:
  struct AudioTrack;
  struct Video;

  void decodeloop();
  // Egress audio thread only (called from mixaudio).
  void tracelevels(const std::vector<float>& livemix,
                   const std::vector<float>* vodmix);

  KeyframeRequest onkeyframe_;

  int levelcalls_ = 0;
  double livesumsq_ = 0;
  double vodsumsq_ = 0;
  size_t busmixed_ = 0;

  std::mutex audiomu_;
  std::string audioconn_;
  std::vector<std::unique_ptr<AudioTrack>> audio_;
  std::vector<float> livemix_;
  std::vector<float> vodmix_;

  std::unique_ptr<Video> video_;
  std::thread decode_;
};

} // namespace mediapipe
