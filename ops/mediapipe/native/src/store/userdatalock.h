#pragma once

#include <cstdint>
#include <memory>
#include <string>

namespace mediapipe {

// One headless instance per userData dir (queue / destinations / peer id
// files are not safe to share). The OS drops the lock when the process dies.
class UserdataLock {
public:
  // Throws "another mediapipe is running with <dir>" when already held.
  static std::unique_ptr<UserdataLock> acquire(const std::string& userdata);
  ~UserdataLock();
  UserdataLock(const UserdataLock&) = delete;
  UserdataLock& operator=(const UserdataLock&) = delete;

private:
  explicit UserdataLock(intptr_t handle) : handle_(handle) {}
  intptr_t handle_;
};

} // namespace mediapipe
