#pragma once

#include <atomic>
#include <condition_variable>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>

#include <nlohmann/json.hpp>
#include <rtc/websocket.hpp>

namespace mediapipe {

// peerjs 1.5.5 PeerServer socket:
// wss://host:port/peerjs?key=&id=&token=&version=
const char* const PEERJS_HOST = "terminal.zed.cafe";
const int PEERJS_PORT = 443;
const char* const PEERJS_KEY = "peerjs";
const char* const PEERJS_VERSION = "1.5.5";
const int PEERJS_HEARTBEAT_MS = 5000;
const char* const PEERJS_STUN = "stun:stun.l.google.com:19302";

std::string peerjssocketurl(const std::string& host, int port,
                            const std::string& id, const std::string& token);
std::string peerjstoken();

// One signaling socket: heartbeat every 5s, JSON frames both ways.
class PeerJsSignal {
public:
  using OnMessage = std::function<void(const nlohmann::json&)>;
  using OnClosed = std::function<void()>;

  PeerJsSignal(OnMessage onmessage, OnClosed onclosed);
  ~PeerJsSignal();

  void open(const std::string& url);
  bool send(const nlohmann::json& message);
  void close();

private:
  void heartbeatloop();

  OnMessage onmessage_;
  OnClosed onclosed_;
  std::shared_ptr<rtc::WebSocket> ws_;
  std::mutex mu_;
  std::condition_variable cv_;
  bool stop_ = false;
  std::thread heartbeat_;
};

} // namespace mediapipe
