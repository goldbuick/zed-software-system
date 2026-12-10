#pragma once

#include <chrono>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <map>
#include <mutex>

namespace mediapipe {

// Single-threaded task loop. Every session / control-plane mutation runs here
// so libdatachannel callbacks never tear down a PeerConnection from inside its
// own callback, and worker threads hand results back with post().
class Loop {
public:
  using Task = std::function<void()>;
  using Clock = std::chrono::steady_clock;

  void post(Task task);
  // Returns a timer id usable with cancel().
  uint64_t after(int ms, Task task);
  void cancel(uint64_t id);
  void run();
  void stop();

private:
  struct Timer {
    uint64_t id;
    Task task;
  };

  uint64_t at(Clock::time_point due, Task task);

  std::mutex mu_;
  std::condition_variable cv_;
  std::multimap<Clock::time_point, Timer> tasks_;
  uint64_t nextid_ = 1;
  bool stop_ = false;
};

} // namespace mediapipe
