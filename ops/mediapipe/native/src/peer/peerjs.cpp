#include "peer/peerjs.h"

#include <chrono>
#include <random>
#include <variant>

#include "statuslog.h"

namespace mediapipe {

std::string peerjssocketurl(const std::string& host, int port,
                            const std::string& id, const std::string& token) {
  return "wss://" + host + ":" + std::to_string(port) +
         "/peerjs?key=" + PEERJS_KEY + "&id=" + id + "&token=" + token +
         "&version=" + PEERJS_VERSION;
}

std::string peerjstoken() {
  static const char* const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
  std::random_device device;
  std::uniform_int_distribution<int> pick(0, 35);
  std::string token;
  for (int i = 0; i < 11; ++i) {
    token.push_back(ALPHABET[pick(device)]);
  }
  return token;
}

PeerJsSignal::PeerJsSignal(OnMessage onmessage, OnClosed onclosed)
    : onmessage_(std::move(onmessage)), onclosed_(std::move(onclosed)) {}

PeerJsSignal::~PeerJsSignal() { close(); }

void PeerJsSignal::open(const std::string& url) {
  rtc::WebSocketConfiguration config;
  ws_ = std::make_shared<rtc::WebSocket>(config);
  ws_->onMessage([this](rtc::message_variant data) {
    if (!std::holds_alternative<std::string>(data)) {
      return;
    }
    const auto parsed =
        nlohmann::json::parse(std::get<std::string>(data), nullptr, false);
    if (parsed.is_discarded() || !parsed.is_object()) {
      return;
    }
    onmessage_(parsed);
  });
  ws_->onClosed([this]() { onclosed_(); });
  ws_->onError([](const std::string& error) {
    tracejson({{"event", "signal:error"}, {"error", error}});
  });
  ws_->open(url);
  heartbeat_ = std::thread([this]() { heartbeatloop(); });
}

bool PeerJsSignal::send(const nlohmann::json& message) {
  auto ws = ws_;
  if (!ws || !ws->isOpen()) {
    return false;
  }
  return ws->send(message.dump());
}

void PeerJsSignal::heartbeatloop() {
  std::unique_lock<std::mutex> lock(mu_);
  while (!stop_) {
    cv_.wait_for(lock, std::chrono::milliseconds(PEERJS_HEARTBEAT_MS));
    if (stop_) {
      break;
    }
    lock.unlock();
    send({{"type", "HEARTBEAT"}});
    lock.lock();
  }
}

void PeerJsSignal::close() {
  {
    std::lock_guard<std::mutex> lock(mu_);
    stop_ = true;
  }
  cv_.notify_all();
  if (heartbeat_.joinable()) {
    heartbeat_.join();
  }
  if (ws_) {
    ws_->resetCallbacks();
    ws_->close();
    ws_.reset();
  }
}

} // namespace mediapipe
