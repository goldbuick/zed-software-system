#include <chrono>
#include <cstdint>
#include <thread>
#include <vector>

#include <doctest/doctest.h>
#include <rtc/rtp.hpp>

#include "peer/rtcpnackrequester.h"

using namespace mediapipe;

namespace {

const uint32_t TEST_SSRC = 0x11223344;
const uint8_t TEST_PT = 96;

rtc::message_ptr makertp(uint16_t seq, uint32_t timestamp, bool marker) {
  auto message = rtc::make_message(sizeof(rtc::RtpHeader) + 4);
  auto* header = reinterpret_cast<rtc::RtpHeader*>(message->data());
  header->preparePacket();
  header->setPayloadType(TEST_PT);
  header->setSeqNumber(seq);
  header->setTimestamp(timestamp);
  header->setSsrc(TEST_SSRC);
  header->setMarker(marker);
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

TEST_CASE("nack requester passes in-order frames through") {
  RtcpNackRequester requester;
  rtc::message_vector messages{makertp(10, 1000, true),
                               makertp(11, 2000, true)};
  std::vector<rtc::message_ptr> sent;
  requester.incoming(messages, [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  });
  REQUIRE(messages.size() == 2);
  CHECK(rtpseq(messages[0]) == 10);
  CHECK(rtpseq(messages[1]) == 11);
  CHECK(sent.empty());
}

TEST_CASE("nack requester NACKs a missing sequence") {
  RtcpNackRequester requester;
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});
  REQUIRE(first.size() == 1);

  rtc::message_vector gap{makertp(3, 2000, true)};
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

TEST_CASE("nack requester forwards a filled gap in order") {
  RtcpNackRequester requester;
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector gap{makertp(3, 2000, true)};
  requester.incoming(gap, [](rtc::message_ptr) {});
  CHECK(gap.empty());

  rtc::message_vector fill{makertp(2, 2000, false)};
  requester.incoming(fill, [](rtc::message_ptr) {});
  REQUIRE(fill.size() == 2);
  CHECK(rtpseq(fill[0]) == 2);
  CHECK(rtpseq(fill[1]) == 3);
}

TEST_CASE("nack requester handles sequence wraparound") {
  RtcpNackRequester requester;
  rtc::message_vector messages{makertp(65535, 1000, true),
                               makertp(0, 2000, true)};
  requester.incoming(messages, [](rtc::message_ptr) {});
  REQUIRE(messages.size() == 2);
  CHECK(rtpseq(messages[0]) == 65535);
  CHECK(rtpseq(messages[1]) == 0);
}

TEST_CASE("nack requester NACKs a wraparound hole") {
  RtcpNackRequester requester;
  rtc::message_vector first{makertp(65534, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});
  REQUIRE(first.size() == 1);

  rtc::message_vector gap{makertp(0, 2000, true)};
  std::vector<rtc::message_ptr> sent;
  requester.incoming(gap, [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  });
  CHECK(gap.empty());
  REQUIRE(sent.size() == 1);
  const auto missing = nackseqs(sent[0]);
  REQUIRE(missing.size() == 1);
  CHECK(missing[0] == 65535);
}

TEST_CASE("nack requester NACKs a lost marker with no later packet") {
  RtcpNackRequester requester;
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector partial{makertp(2, 2000, false)};
  std::vector<rtc::message_ptr> sent;
  requester.incoming(partial, [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  });
  CHECK(partial.empty());
  CHECK(sent.empty());

  std::this_thread::sleep_for(std::chrono::milliseconds(25));
  requester.tick();
  REQUIRE(sent.size() == 1);
  const auto missing = nackseqs(sent[0]);
  REQUIRE(missing.size() == 1);
  CHECK(missing[0] == 3);
}

TEST_CASE("nack requester drops an expired hole") {
  int losses = 0;
  RtcpNackRequester requester([&]() { losses += 1; }, 20);
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector gap{makertp(3, 2000, true)};
  requester.incoming(gap, [](rtc::message_ptr) {});
  CHECK(gap.empty());
  CHECK(losses == 0);

  std::this_thread::sleep_for(std::chrono::milliseconds(40));
  rtc::message_vector later{makertp(4, 3000, true)};
  requester.incoming(later, [](rtc::message_ptr) {});
  CHECK(losses == 1);
  CHECK(later.empty());
}

TEST_CASE("nack requester expires a hole on tick without later packets") {
  int losses = 0;
  RtcpNackRequester requester([&]() { losses += 1; }, 20);
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});

  rtc::message_vector gap{makertp(3, 2000, true)};
  requester.incoming(gap, [](rtc::message_ptr) {});
  CHECK(gap.empty());
  CHECK(losses == 0);

  std::this_thread::sleep_for(std::chrono::milliseconds(40));
  requester.tick();
  CHECK(losses == 1);
}

TEST_CASE("nack requester retries NACK through the hold window") {
  RtcpNackRequester requester({}, 200);
  rtc::message_vector first{makertp(1, 1000, true)};
  requester.incoming(first, [](rtc::message_ptr) {});

  std::vector<rtc::message_ptr> sent;
  auto capture = [&](rtc::message_ptr message) {
    sent.push_back(std::move(message));
  };
  rtc::message_vector gap{makertp(3, 2000, true)};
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

TEST_CASE("nack requester passes RTCP control through") {
  RtcpNackRequester requester;
  rtc::message_vector messages{makecontrol(), makertp(7, 1000, true)};
  requester.incoming(messages, [](rtc::message_ptr) {});
  REQUIRE(messages.size() == 2);
  CHECK(messages[0]->type == rtc::Message::Control);
  CHECK(messages[1]->type == rtc::Message::Binary);
  CHECK(rtpseq(messages[1]) == 7);
}
