#include "paths.h"

#include <cstdint>
#include <cstdlib>
#include <filesystem>
#include <stdexcept>
#include <vector>

#if defined(__APPLE__)
#include <mach-o/dyld.h>
#elif defined(_WIN32)
#include <windows.h>
#endif

namespace mediapipe {

namespace {

std::string readenv(const char* name) {
  if (!name) {
    return "";
  }
  const char* value = std::getenv(name);
  return value ? trim(value) : "";
}

} // namespace

std::string trim(const std::string& value) {
  const char* space = " \t\r\n\f\v";
  const size_t start = value.find_first_not_of(space);
  if (start == std::string::npos) {
    return "";
  }
  const size_t end = value.find_last_not_of(space);
  return value.substr(start, end - start + 1);
}

std::string joinpath(const std::string& dir, const std::string& name) {
  if (dir.empty()) {
    return name;
  }
  const char last = dir.back();
  if (last == '/' || last == '\\') {
    return dir + name;
  }
#ifdef _WIN32
  return dir + "\\" + name;
#else
  return dir + "/" + name;
#endif
}

std::string defaultuserdatadir() {
#if defined(_WIN32)
  const std::string appdata = readenv("APPDATA");
  if (appdata.empty()) {
    throw std::runtime_error("APPDATA is not set");
  }
  return joinpath(appdata, APP_NAME);
#else
  const std::string home = readenv("HOME");
  if (home.empty()) {
    throw std::runtime_error("HOME is not set");
  }
#if defined(__APPLE__)
  return joinpath(joinpath(joinpath(home, "Library"), "Application Support"),
                  APP_NAME);
#else
  const std::string xdg = readenv("XDG_CONFIG_HOME");
  return joinpath(xdg.empty() ? joinpath(home, ".config") : xdg, APP_NAME);
#endif
#endif
}

std::string defaultcachedir() {
#if defined(_WIN32)
  const std::string appdata = readenv("APPDATA");
  if (appdata.empty()) {
    throw std::runtime_error("APPDATA is not set");
  }
  return joinpath(appdata, "mediapipe");
#else
  const std::string home = readenv("HOME");
  if (home.empty()) {
    throw std::runtime_error("HOME is not set");
  }
#if defined(__APPLE__)
  return joinpath(joinpath(joinpath(home, "Library"), "Caches"), "mediapipe");
#else
  const std::string xdg = readenv("XDG_CACHE_HOME");
  return joinpath(xdg.empty() ? joinpath(home, ".cache") : xdg, "mediapipe");
#endif
#endif
}

std::string resolvestorepath(const std::string& userdata,
                             const char* primaryenv, const char* legacyenv,
                             const std::string& name) {
  std::string override = readenv(primaryenv);
  if (override.empty()) {
    override = readenv(legacyenv);
  }
  if (!override.empty()) {
    return override;
  }
  return joinpath(userdata, name);
}

std::string executabledir() {
#if defined(__APPLE__)
  uint32_t size = 0;
  _NSGetExecutablePath(nullptr, &size);
  std::vector<char> buf(size + 1, 0);
  if (_NSGetExecutablePath(buf.data(), &size) != 0) {
    throw std::runtime_error("executable path unavailable");
  }
  const std::filesystem::path exe(buf.data());
#elif defined(_WIN32)
  std::vector<wchar_t> buf(MAX_PATH);
  DWORD n = 0;
  while ((n = GetModuleFileNameW(nullptr, buf.data(), DWORD(buf.size()))) ==
         buf.size()) {
    buf.resize(buf.size() * 2);
  }
  if (n == 0) {
    throw std::runtime_error("executable path unavailable");
  }
  const std::filesystem::path exe(std::wstring(buf.data(), n));
#else
  const std::filesystem::path exe =
      std::filesystem::read_symlink("/proc/self/exe");
#endif
  return std::filesystem::weakly_canonical(exe).parent_path().string();
}

} // namespace mediapipe
