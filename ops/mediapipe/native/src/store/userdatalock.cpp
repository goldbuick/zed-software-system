#include "store/userdatalock.h"

#include <filesystem>
#include <stdexcept>
#include <system_error>

#ifdef _WIN32
#include <windows.h>
#else
#include <cerrno>
#include <cstring>
#include <fcntl.h>
#include <sys/file.h>
#include <unistd.h>
#endif

#include "paths.h"

namespace mediapipe {

std::unique_ptr<UserdataLock>
UserdataLock::acquire(const std::string& userdata) {
  std::error_code ec;
  std::filesystem::create_directories(userdata, ec);
  const std::string lockpath = joinpath(userdata, "mediapipe.lock");
  const std::string busy = "another mediapipe is running with " + userdata;
#ifdef _WIN32
  const HANDLE file = CreateFileW(std::filesystem::path(lockpath).c_str(),
                                  GENERIC_READ | GENERIC_WRITE,
                                  FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                                  OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
  if (file == INVALID_HANDLE_VALUE) {
    throw std::runtime_error("cannot open " + lockpath + ": error " +
                             std::to_string(GetLastError()));
  }
  OVERLAPPED at{};
  if (!LockFileEx(file, LOCKFILE_EXCLUSIVE_LOCK | LOCKFILE_FAIL_IMMEDIATELY, 0,
                  1, 0, &at)) {
    CloseHandle(file);
    throw std::runtime_error(busy);
  }
  return std::unique_ptr<UserdataLock>(
      new UserdataLock(reinterpret_cast<intptr_t>(file)));
#else
  const int fd = ::open(lockpath.c_str(), O_RDWR | O_CREAT | O_CLOEXEC, 0644);
  if (fd < 0) {
    throw std::runtime_error("cannot open " + lockpath + ": " +
                             std::strerror(errno));
  }
  if (::flock(fd, LOCK_EX | LOCK_NB) != 0) {
    ::close(fd);
    throw std::runtime_error(busy);
  }
  return std::unique_ptr<UserdataLock>(new UserdataLock(fd));
#endif
}

UserdataLock::~UserdataLock() {
#ifdef _WIN32
  CloseHandle(reinterpret_cast<HANDLE>(handle_));
#else
  ::close(int(handle_));
#endif
}

} // namespace mediapipe
