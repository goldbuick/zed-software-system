#pragma once

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "media/analyser.h"
#include "media/compositor.h"
#include "media/decoder.h"
#include "media/encoders.h"
#include "media/mediatypes.h"

namespace mediapipe {

struct TvPlayback {
  std::string path;
  bool audioonly = false;
  std::string artwork;
};

// Callbacks run on engine threads; the owner hops them onto its loop.
struct TvEngineEvents {
  // Playback token from play(): media reached its end (or failed mid-way).
  std::function<void(uint64_t token, const std::string& error)> onended;
  // GL / encoder bring-up failed; the engine cannot produce video.
  std::function<void(const std::string& error)> onfatal;
};

// The board TV media plane (playback.ts + streamcompositor.ts): libav
// decode, NanoVG/VHS compositor, openh264 + opus, fanned out to every board
// TV call. Threads idle while nobody is subscribed.
class TvEngine : public BoardTvSource {
public:
  // Throws when presetsdir holds no milkdrop presets.
  TvEngine(std::string fontpath, std::string presetsdir, TvEngineEvents events);
  ~TvEngine() override;
  TvEngine(const TvEngine&) = delete;
  TvEngine& operator=(const TvEngine&) = delete;

  void start();
  void shutdown();

  int subscribe(MediaSink onvideo, MediaSink onaudio) override;
  void unsubscribe(int id) override;
  void requestkeyframe() override;

  // Throws std::runtime_error when the file cannot be opened; returns the
  // playback token reported back through onended.
  uint64_t play(const TvPlayback& playback);
  void stop();
  bool playing();
  void sethold(bool hold);
  void sethud(const std::string& phase, const std::string& detail);
  void setmetalines(const std::vector<std::string>& lines);
  // visualizer.ts switchrandompreset: the new preset id, or false + error.
  bool switchviz(std::string& presetid, std::string& error);

private:
  void renderloop();
  void audioloop();
  bool active();
  double seconds() const;

  std::string fontpath_;
  std::string presetsdir_;
  std::vector<std::string> vizpool_;
  TvEngineEvents events_;
  MediaFanout fanout_;
  Analyser analyser_;

  std::mutex mu_;
  std::condition_variable wake_;
  std::shared_ptr<MediaDecoder> decoder_;
  uint64_t token_ = 0;
  bool endedsent_ = false;
  bool held_ = false;
  double clock_ = 0;
  CompositorScene scene_;
  std::shared_ptr<RgbaImage> artwork_;
  bool artworkdirty_ = false;
  bool videoreset_ = false;
  bool vizreset_ = false;

  std::atomic<bool> stopping_{false};
  std::thread render_;
  std::thread audio_;
  std::chrono::steady_clock::time_point epoch_;
};

} // namespace mediapipe
