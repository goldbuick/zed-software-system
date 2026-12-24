#pragma once

#include <chrono>
#include <cstdint>
#include <map>
#include <mutex>

#include <rtc/mediahandler.hpp>
#include <rtc/message.hpp>

#include "peer/rtcpnackrequester.h"

namespace mediapipe {

// Packet-mode reorder + NACK for cafe broadcast Opus. Unlike H264, Opus
// packets are emitted as soon as the sequence is contiguous; a hole is
// NACKed and skipped after the hold window so decode can continue.
class RtcpPacketNackRequester : public rtc::MediaHandler {
public:
  explicit RtcpPacketNackRequester(int holdms = NACK_HOLD_MS);

  void incoming(rtc::message_vector& messages,
                const rtc::message_callback& send) override;
  // Retry NACK / expire a hold when no RTP is arriving. Uses the last send
  // callback from incoming().
  void tick();

private:
  using Clock = std::chrono::steady_clock;

  void sendnack(const rtc::message_callback& send);
  bool maybeexpire();
  void flushpackets(rtc::message_vector& out);
  bool holeopen() const;
  uint16_t maxbuffered() const;
  void notehole(const rtc::message_callback& send);

  int holdms_ = NACK_HOLD_MS;

  std::mutex mu_;
  bool started_ = false;
  uint16_t nextseq_ = 0;
  uint32_t mediassrc_ = 0;
  std::map<uint16_t, rtc::message_ptr> buffer_;
  bool hole_ = false;
  Clock::time_point holestart_{};
  Clock::time_point lastnack_{};
  rtc::message_callback send_;
};

} // namespace mediapipe
