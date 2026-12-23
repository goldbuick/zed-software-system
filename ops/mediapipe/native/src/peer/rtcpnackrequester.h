#pragma once

#include <chrono>
#include <cstdint>
#include <functional>
#include <map>
#include <mutex>

#include <rtc/mediahandler.hpp>
#include <rtc/message.hpp>

namespace mediapipe {

// Hold a sequence hole this long so a late or retransmitted packet can fill it.
const int NACK_HOLD_MS = 80;
const int NACK_RETRY_MS = 20;
const int NACK_RETRY_MAX = 3;
const size_t NACK_BUFFER_CAP = 512;

// Receive-side NACK + reorder for cafe broadcast H264. Incoming RTP is held
// until a frame is contiguous through its marker; holes send RTCP NACK.
// An unrecovered hole drops the incomplete frame and calls onloss.
class RtcpNackRequester : public rtc::MediaHandler {
public:
  using LossCallback = std::function<void()>;

  explicit RtcpNackRequester(LossCallback onloss = {},
                             int holdms = NACK_HOLD_MS);

  void incoming(rtc::message_vector& messages,
                const rtc::message_callback& send) override;

private:
  using Clock = std::chrono::steady_clock;

  void sendnack(const rtc::message_callback& send);
  bool maybeexpire();
  void flushframes(rtc::message_vector& out);
  bool holeopen() const;
  uint16_t maxbuffered() const;

  LossCallback onloss_;
  int holdms_ = NACK_HOLD_MS;

  std::mutex mu_;
  bool started_ = false;
  uint16_t nextseq_ = 0;
  uint32_t mediassrc_ = 0;
  std::map<uint16_t, rtc::message_ptr> buffer_;
  bool hole_ = false;
  Clock::time_point holestart_{};
  Clock::time_point lastnack_{};
  int nackcount_ = 0;
};

} // namespace mediapipe
