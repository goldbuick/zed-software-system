#pragma once

#include <functional>
#include <map>
#include <string>
#include <vector>

namespace mediapipe {

using SubprocessLine = std::function<void(const std::string&)>;

struct SubprocessOpts {
  std::vector<std::string> argv;
  std::string cwd;
  // Added on top of the inherited environment.
  std::map<std::string, std::string> env;
  // 0 = no ceiling.
  int timeoutms = 0;
  // Polled every few ms; true terminates the child (Node child.kill()).
  std::function<bool()> shouldstop;
  // Node readline semantics: \n, \r\n and \r all end a line.
  SubprocessLine onstdoutline;
  SubprocessLine onstderrline;
};

struct SubprocessResult {
  // Non-empty when the child never started (Node 'error' event).
  std::string spawnerror;
  // -1 when the child died by signal or was stopped (Node `code === null`).
  int code = -1;
  bool timedout = false;
  bool stopped = false;
  std::string stdouttext;
  std::string stderrtext;
};

SubprocessResult runsubprocess(const SubprocessOpts& opts);

// Feeds chunks, emits complete lines (readline rules), flush() emits the tail.
class LineSplitter {
public:
  explicit LineSplitter(SubprocessLine online) : online_(std::move(online)) {}
  void feed(const char* data, size_t size);
  void flush();

private:
  SubprocessLine online_;
  std::string partial_;
  bool lastcr_ = false;
};

} // namespace mediapipe
