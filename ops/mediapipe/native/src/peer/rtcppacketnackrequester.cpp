#include "peer/rtcppacketnackrequester.h"

#include <vector>

#include <rtc/rtp.hpp>

#include "peer/rtcpnackrequester.h"

namespace mediapipe {

namespace {

bool seqbefore(uint16_t a, uint16_t b) { return int16_t(a - b) < 0; }

rtc::RtpHeader* rtpheader(const rtc::message_ptr& message) {
  if (!message || message->size() < sizeof(rtc::RtpHeader)) {
    return nullptr;
  }
  return reinterpret_cast<rtc::RtpHeader*>(message->data());
}

} // namespace

RtcpPacketNackRequester::RtcpPacketNackRequester(int holdms)
    : holdms_(holdms) {}

void RtcpPacketNackRequester::incoming(rtc::message_vector& messages,
                                       const rtc::message_callback& send) {
  rtc::message_vector out;
  {
    std::lock_guard<std::mutex> lock(mu_);
    if (send) {
      send_ = send;
    }
    for (auto& message : messages) {
      if (!message) {
        continue;
      }
      if (message->type == rtc::Message::Control) {
        out.push_back(std::move(message));
        continue;
      }
      rtc::RtpHeader* header = rtpheader(message);
      if (!header || message->size() < header->getSize()) {
        continue;
      }
      mediassrc_ = header->ssrc();
      const uint16_t seq = header->seqNumber();
      if (!started_) {
        started_ = true;
        nextseq_ = seq;
      }
      if (seqbefore(seq, nextseq_)) {
        continue;
      }
      buffer_[seq] = std::move(message);
    }

    maybeexpire();
    flushpackets(out);
    notehole(send_ ? send_ : send);
  }
  messages.swap(out);
}

void RtcpPacketNackRequester::tick() {
  rtc::message_callback send;
  {
    std::lock_guard<std::mutex> lock(mu_);
    send = send_;
    maybeexpire();
    notehole(send);
  }
}

bool RtcpPacketNackRequester::holeopen() const {
  if (buffer_.empty()) {
    return false;
  }
  if (buffer_.find(nextseq_) != buffer_.end()) {
    return false;
  }
  for (const auto& entry : buffer_) {
    if (entry.first == nextseq_ || !seqbefore(entry.first, nextseq_)) {
      return true;
    }
  }
  return false;
}

uint16_t RtcpPacketNackRequester::maxbuffered() const {
  uint16_t best = nextseq_;
  bool any = false;
  for (const auto& entry : buffer_) {
    if (!any || seqbefore(best, entry.first)) {
      best = entry.first;
      any = true;
    }
  }
  return best;
}

void RtcpPacketNackRequester::sendnack(const rtc::message_callback& send) {
  if (!send || !holeopen()) {
    return;
  }
  std::vector<uint16_t> missing;
  const uint16_t last = maxbuffered();
  for (uint16_t seq = nextseq_;; ++seq) {
    if (buffer_.find(seq) == buffer_.end()) {
      missing.push_back(seq);
    }
    if (seq == last) {
      break;
    }
  }
  if (missing.empty()) {
    return;
  }
  auto message = rtc::make_message(
      rtc::RtcpNack::Size(unsigned(missing.size())), rtc::Message::Control);
  auto* nack = reinterpret_cast<rtc::RtcpNack*>(message->data());
  nack->preparePacket(mediassrc_, unsigned(missing.size()));
  unsigned int fcicount = 0;
  uint16_t fcipid = 0;
  for (uint16_t seq : missing) {
    nack->addMissingPacket(&fcicount, &fcipid, seq);
  }
  nack->header.header.setLength(uint16_t(2 + fcicount));
  message->resize(nack->header.header.lengthInBytes());
  send(message);
}

bool RtcpPacketNackRequester::maybeexpire() {
  if (!holeopen()) {
    return false;
  }
  if (buffer_.size() < NACK_BUFFER_CAP && hole_) {
    const auto age = Clock::now() - holestart_;
    if (age < std::chrono::milliseconds(holdms_)) {
      return false;
    }
  } else if (buffer_.size() < NACK_BUFFER_CAP) {
    return false;
  }

  // Skip the hole so later packets can decode; do not drop them.
  while (holeopen()) {
    nextseq_ = uint16_t(nextseq_ + 1);
  }
  hole_ = false;
  return true;
}

void RtcpPacketNackRequester::flushpackets(rtc::message_vector& out) {
  while (buffer_.find(nextseq_) != buffer_.end()) {
    auto it = buffer_.find(nextseq_);
    out.push_back(it->second);
    buffer_.erase(it);
    nextseq_ = uint16_t(nextseq_ + 1);
  }
}

void RtcpPacketNackRequester::notehole(const rtc::message_callback& send) {
  if (holeopen()) {
    if (!hole_) {
      hole_ = true;
      holestart_ = Clock::now();
    }
    const auto now = Clock::now();
    if (lastnack_.time_since_epoch().count() == 0 ||
        now - lastnack_ >= std::chrono::milliseconds(NACK_RETRY_MS)) {
      sendnack(send);
      lastnack_ = now;
    }
  } else {
    hole_ = false;
    lastnack_ = {};
  }
}

} // namespace mediapipe
