#pragma once

#include <cstdint>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

namespace mediapipe {

// pcmpipe.ts: localhost TCP PCM pipes for ffmpeg s16le listen inputs.
int getfreeport();
std::string tcplistenurl(int port);

class PcmSocket {
public:
  // Retries until ffmpeg's listen input accepts; throws
  // "pcm connect timeout :<port>: <reason>" past timeoutms.
  static std::unique_ptr<PcmSocket> connect(int port, int timeoutms = 8000);
  ~PcmSocket();
  PcmSocket(const PcmSocket&) = delete;
  PcmSocket& operator=(const PcmSocket&) = delete;

  // writepcmsocket: never blocks; drops the chunk once PCM_WRITE_MAX_QUEUED
  // is already pending. False once the socket is gone or the chunk dropped.
  bool write(const uint8_t* data, size_t size);
  bool destroyed();
  void end();

private:
  explicit PcmSocket(intptr_t fd) : fd_(fd) {}
  void flushlocked();
  void closelocked();

  std::mutex mu_;
  intptr_t fd_;
  std::vector<uint8_t> pending_;
};

} // namespace mediapipe
