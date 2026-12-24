#include <chrono>
#include <cstdint>
#include <thread>
#include <vector>

#include <doctest/doctest.h>
#include <rtc/rtp.hpp>

#include "peer/rtcppacketnackrequester.h"

using namespace mediapipe;

namespace {

const uint32_t TEST_SSRC = 0x11223344;
const uint8_t TEST_PT = 111;

rtc::message_ptr makertp(uint16_t seq, uint32_t timestamp) {
  auto message = rtc::make_message(sizeof(rtc::RtpHeader) + 4);
  auto* header = reinterpret_cast<rtc::RtpHeader*>(message->data());
  header->preparePacket();
  header->setPayloadType(TEST_PT);
  header->setSeqNumber(seq);
  header->setTimestamp(timestamp);
  header->setSsrc(TEST_SSRC);
  header->setMarker(false);
  return message;
}

rtc::message_ptr makecontrol() {
  auto message = rtc::make_message(8, rtc::Message::Control);
  return message;
}

uint16_t rtpseq(const rtc::message_ptr& message) {
  return reinterpret_cast<rtc::RtpHeader*>(message->data())->seqNumber();
}

std::vector<uint16_t> nackseqs(const rtc::message_ptr& message) {
  auto* nack = reinterpret_cast<rtc::RtcpNack*>(message->data());
  std::vector<uint16_t> out;
  const unsigned int fields = nack->getSeqNoCount();
  for (unsigned int i = 0; i < fields; ++i) {
    auto seqs = nack->parts[i].getSequenceNumbers();
    out.insert(out.end(), seqs.begin(), seqs.end());
  }
  return out;
}

} // namespace

TEST_CASE("packet nack requester emits Opus packets without a marker") {
  RtcpPacketNackRequester requester;
  rtc::message_vector messages{makertp(10, 1000), makertp(11, 1960)};
  std::vector<rtc::message_ptr> sent;
  requester.incoming(messages, [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  });
  REQUIRE(messages.size() == 2);
  CHECK(rtpseq(messages[0]) == 10);
  CHECK(rtpseq(messages[1]) == 11);
  CHECK(sent.empty());
}

TEST_CASE("packet nack requester NACKs a missing Opus sequence") {
  RtcpPacketNackRequester requester;
  rtc::message_vector first{makertp(1, 1000)};
  requester.incoming(first, [](rtc::message_ptr) {});
  REQUIRE(first.size() == 1);

  rtc::message_vector gap{makertp(3, 1960)};
  std::vector<rtc::message_ptr> sent;
  requester.incoming(gap, [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  });
  CHECK(gap.empty());
  REQUIRE(sent.size() == 1);
  CHECK(sent[0]->type == rtc::Message::Control);
  const auto missing = nackseqs(sent[0]);
  REQUIRE(missing.size() == 1);
  CHECK(missing[0] == 2);
}

TEST_CASE("packet nack requester forwards a filled Opus gap in order") {
  RtcpPacketNackRequester requester;
  rtc::message_vector first{makertp(1, 1000)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector gap{makertp(3, 1960)};
  requester.incoming(gap, [](rtc::message_ptr) {});
  CHECK(gap.empty());

  rtc::message_vector fill{makertp(2, 1480)};
  requester.incoming(fill, [](rtc::message_ptr) {});
  REQUIRE(fill.size() == 2);
  CHECK(rtpseq(fill[0]) == 2);
  CHECK(rtpseq(fill[1]) == 3);
}

TEST_CASE("packet nack requester handles Opus sequence wraparound") {
  RtcpPacketNackRequester requester;
  rtc::message_vector messages{makertp(65535, 1000), makertp(0, 1480)};
  requester.incoming(messages, [](rtc::message_ptr) {});
  REQUIRE(messages.size() == 2);
  CHECK(rtpseq(messages[0]) == 65535);
  CHECK(rtpseq(messages[1]) == 0);
}

TEST_CASE("packet nack requester skips an expired Opus hole") {
  RtcpPacketNackRequester requester(20);
  rtc::message_vector first{makertp(1, 1000)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector gap{makertp(3, 1960)};
  requester.incoming(gap, [](rtc::message_ptr) {});
  CHECK(gap.empty());

  std::this_thread::sleep_for(std::chrono::milliseconds(40));
  rtc::message_vector later{makertp(4, 2440)};
  requester.incoming(later, [](rtc::message_ptr) {});
  REQUIRE(later.size() == 2);
  CHECK(rtpseq(later[0]) == 3);
  CHECK(rtpseq(later[1]) == 4);
}

TEST_CASE("packet nack requester retries NACK through the hold window") {
  RtcpPacketNackRequester requester(200);
  rtc::message_vector first{makertp(1, 1000)};
  requester.incoming(first, [](rtc::message_ptr) {});

  std::vector<rtc::message_ptr> sent;
  auto capture = [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  };
  rtc::message_vector gap{makertp(3, 1960)};
  requester.incoming(gap, capture);
  CHECK(gap.empty());
  REQUIRE(sent.size() == 1);

  std::this_thread::sleep_for(std::chrono::milliseconds(25));
  requester.tick();
  std::this_thread::sleep_for(std::chrono::milliseconds(25));
  requester.tick();
  std::this_thread::sleep_for(std::chrono::milliseconds(25));
  requester.tick();
  CHECK(sent.size() >= 4);
}

TEST_CASE("packet nack requester passes RTCP control through") {
  RtcpPacketNackRequester requester;
  rtc::message_vector messages{makecontrol(), makertp(7, 1000)};
  requester.incoming(messages, [](rtc::message_ptr) {});
  REQUIRE(messages.size() == 2);
  CHECK(messages[0]->type == rtc::Message::Control);
  CHECK(messages[1]->type == rtc::Message::Binary);
  CHECK(rtpseq(messages[1]) == 7);
}
