#include "peer/rtcpnackrequester.h"

#include <vector>

#include <rtc/rtp.hpp>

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

RtcpNackRequester::RtcpNackRequester(LossCallback onloss, int holdms)
    : onloss_(std::move(onloss)), holdms_(holdms) {}

void RtcpNackRequester::incoming(rtc::message_vector& messages,
                                 const rtc::message_callback& send) {
  rtc::message_vector out;
  bool lost = false;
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
      lastpacket_ = Clock::now();
    }

    lost = maybeexpire();
    flushframes(out);
    notehole(send_ ? send_ : send);
  }
  messages.swap(out);
  if (lost && onloss_) {
    onloss_();
  }
}

void RtcpNackRequester::tick() {
  rtc::message_callback send;
  bool lost = false;
  {
    std::lock_guard<std::mutex> lock(mu_);
    send = send_;
    lost = maybeexpire();
    notehole(send);
  }
  if (lost && onloss_) {
    onloss_();
  }
}

bool RtcpNackRequester::incompleteau() const {
  if (buffer_.empty() || buffer_.find(nextseq_) == buffer_.end()) {
    return false;
  }
  uint16_t seq = nextseq_;
  for (auto it = buffer_.find(seq); it != buffer_.end();
       it = buffer_.find(seq)) {
    rtc::RtpHeader* header = rtpheader(it->second);
    if (header && header->marker()) {
      return false;
    }
    seq = uint16_t(seq + 1);
  }
  return true;
}

uint16_t RtcpNackRequester::firstmissing() const {
  uint16_t seq = nextseq_;
  while (buffer_.find(seq) != buffer_.end()) {
    rtc::RtpHeader* header = rtpheader(buffer_.find(seq)->second);
    if (header && header->marker()) {
      return uint16_t(seq + 1);
    }
    seq = uint16_t(seq + 1);
  }
  return seq;
}

bool RtcpNackRequester::holeopen() const {
  if (buffer_.empty()) {
    return false;
  }
  const uint16_t missing = firstmissing();
  for (const auto& entry : buffer_) {
    if (entry.first == missing || !seqbefore(entry.first, missing)) {
      return true;
    }
  }
  if (!incompleteau()) {
    return false;
  }
  const auto age = Clock::now() - lastpacket_;
  return age >= std::chrono::milliseconds(NACK_RETRY_MS);
}

uint16_t RtcpNackRequester::maxbuffered() const {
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

void RtcpNackRequester::sendnack(const rtc::message_callback& send) {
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
  if (missing.empty() && incompleteau()) {
    missing.push_back(firstmissing());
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

bool RtcpNackRequester::maybeexpire() {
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

  // Drop every held packet through the last seq of the incomplete span so
  // the depacketizer never sees a truncated access unit.
  uint16_t resume = uint16_t(maxbuffered() + 1);
  buffer_.clear();
  nextseq_ = resume;
  started_ = true;
  hole_ = false;
  return true;
}

void RtcpNackRequester::flushframes(rtc::message_vector& out) {
  while (buffer_.find(nextseq_) != buffer_.end()) {
    uint16_t seq = nextseq_;
    std::vector<rtc::message_ptr> run;
    bool complete = false;
    while (true) {
      auto it = buffer_.find(seq);
      if (it == buffer_.end()) {
        break;
      }
      run.push_back(it->second);
      rtc::RtpHeader* header = rtpheader(it->second);
      if (header && header->marker()) {
        complete = true;
        break;
      }
      seq = uint16_t(seq + 1);
    }
    if (!complete) {
      break;
    }
    for (const auto& packet : run) {
      rtc::RtpHeader* header = rtpheader(packet);
      if (header) {
        buffer_.erase(header->seqNumber());
      }
      out.push_back(packet);
    }
    nextseq_ = uint16_t(seq + 1);
  }
}

void RtcpNackRequester::notehole(const rtc::message_callback& send) {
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
