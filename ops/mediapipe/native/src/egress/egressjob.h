#pragma once

#include <atomic>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "egress/pcmsocket.h"

namespace reproc {
class process;
}

namespace mediapipe {

struct EgressJobOpts {
  std::string ffmpeg;
  // buildrtmpegressargs output (no argv[0]).
  std::vector<std::string> args;
  int liveport = 0;
  // 0 = single live AAC track.
  int vodport = 0;
  int fps = 60;
  // Called on the pump threads.
  std::function<std::shared_ptr<const std::vector<uint8_t>>()> composeframe;
  std::function<void(int16_t* live, int16_t* vod, size_t frames)> mixaudio;
  // Called on the IO thread; the owner hops to its own thread.
  std::function<void(const std::string& text)> onstderr;
  std::function<void(int code)> onexit;
};

// rtmpegress.ts / ertmp.ts job: one ffmpeg child fed yuv420p on stdin and
// s16le PCM over localhost TCP. Frames are dropped while stdin is busy.
class EgressJob {
public:
  // Blocks until ffmpeg accepts the PCM sockets; throws on spawn/connect.
  static std::unique_ptr<EgressJob> start(EgressJobOpts opts);
  ~EgressJob();
  EgressJob(const EgressJob&) = delete;
  EgressJob& operator=(const EgressJob&) = delete;

  // stopertmpjob: end PCM, close stdin, SIGTERM; joins every thread.
  void stop();

private:
  explicit EgressJob(EgressJobOpts opts);
  void ioloop();
  void videoloop();
  void audioloop();

  EgressJobOpts opts_;
  std::unique_ptr<reproc::process> proc_;
  std::unique_ptr<PcmSocket> live_;
  std::unique_ptr<PcmSocket> vod_;
  std::atomic<bool> stopping_{false};
  std::atomic<bool> pumping_{false};
  std::mutex mailboxmu_;
  std::shared_ptr<const std::vector<uint8_t>> mailbox_;
  std::atomic<uint64_t> dropped_{0};
  std::thread io_;
  std::thread video_;
  std::thread audio_;
};

} // namespace mediapipe
