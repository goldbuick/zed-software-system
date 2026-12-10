#include "peer/loop.h"

namespace mediapipe {

void Loop::post(Task task) { at(Clock::now(), std::move(task)); }

uint64_t Loop::after(int ms, Task task) {
  return at(Clock::now() + std::chrono::milliseconds(ms), std::move(task));
}

void Loop::cancel(uint64_t id) {
  std::lock_guard<std::mutex> lock(mu_);
  for (auto it = tasks_.begin(); it != tasks_.end(); ++it) {
    if (it->second.id == id) {
      tasks_.erase(it);
      return;
    }
  }
}

void Loop::run() {
  std::unique_lock<std::mutex> lock(mu_);
  while (!stop_) {
    if (tasks_.empty()) {
      cv_.wait(lock);
      continue;
    }
    auto next = tasks_.begin();
    if (next->first > Clock::now()) {
      cv_.wait_until(lock, next->first);
      continue;
    }
    Task task = std::move(next->second.task);
    tasks_.erase(next);
    lock.unlock();
    task();
    lock.lock();
  }
}

void Loop::stop() {
  {
    std::lock_guard<std::mutex> lock(mu_);
    stop_ = true;
  }
  cv_.notify_all();
}

uint64_t Loop::at(Clock::time_point due, Task task) {
  uint64_t id = 0;
  {
    std::lock_guard<std::mutex> lock(mu_);
    id = nextid_++;
    tasks_.emplace(due, Timer{id, std::move(task)});
  }
  cv_.notify_all();
  return id;
}

} // namespace mediapipe
