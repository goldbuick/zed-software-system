#include <doctest/doctest.h>

#include <cstdio>
#include <stdexcept>
#include <string>

#include "goldens.h"
#include "peer/binarypack.h"
#include "peer/chunker.h"

using mediapipe::BpBytes;
using mediapipe::BpValue;

namespace {

std::string tohex(const BpBytes& bytes) {
  std::string out;
  char buf[3];
  for (uint8_t b : bytes) {
    std::snprintf(buf, sizeof(buf), "%02x", b);
    out += buf;
  }
  return out;
}

BpBytes fromhex(const std::string& hex) {
  BpBytes out;
  for (size_t i = 0; i + 1 < hex.size(); i += 2) {
    out.push_back(
        static_cast<uint8_t>(std::stoul(hex.substr(i, 2), nullptr, 16)));
  }
  return out;
}

} // namespace

TEST_CASE("bppack matches peerjs-js-binarypack bytes") {
  const auto& cases = orderedgoldens().at("binarypack");
  REQUIRE(cases.size() > 30);
  for (const auto& item : cases) {
    const BpValue& value = item.at("value");
    CAPTURE(value.dump());
    CHECK(tohex(mediapipe::bppack(value)) == item.at("hex").get<std::string>());
  }
}

TEST_CASE("bpunpack round-trips JS bytes") {
  for (const auto& item : orderedgoldens().at("binarypack")) {
    const BpValue& value = item.at("value");
    CAPTURE(value.dump());
    const BpValue decoded =
        mediapipe::bpunpack(fromhex(item.at("hex").get<std::string>()));
    if (value.is_number()) {
      CHECK(decoded.get<double>() == value.get<double>());
    } else {
      CHECK(decoded == value);
    }
  }
}

TEST_CASE("bp raw bytes + 32-bit string header") {
  const auto& raw = orderedgoldens().at("binarypackraw");
  const BpValue decoded =
      mediapipe::bpunpack(fromhex(raw.at("hex").get<std::string>()));
  REQUIRE(decoded.at("data").is_binary());
  const std::vector<uint8_t> want = raw.at("bytes").get<std::vector<uint8_t>>();
  CHECK(static_cast<const std::vector<uint8_t>&>(
            decoded.at("data").get_binary()) == want);
  CHECK(tohex(mediapipe::bppack(decoded)) == raw.at("hex").get<std::string>());

  const BpBytes big = mediapipe::bppack(BpValue(std::string(70000, 'z')));
  CHECK(tohex(BpBytes(big.begin(), big.begin() + 5)) == "d900011170");
  CHECK(mediapipe::bpunpack(big).get<std::string>().size() == 70000);
}

TEST_CASE("bpunpack rejects hostile input") {
  CHECK_THROWS_AS(mediapipe::bpunpack(BpBytes{}), std::runtime_error);
  CHECK_THROWS_AS(mediapipe::bpunpack(BpBytes{0xd9, 0xff, 0xff, 0xff, 0xff}),
                  std::runtime_error);
  CHECK_THROWS_AS(mediapipe::bpunpack(BpBytes{0xdd, 0x7f, 0xff, 0xff, 0xff}),
                  std::runtime_error);
  BpBytes deep(100, 0x91);
  deep.push_back(0x00);
  CHECK_THROWS_AS(mediapipe::bpunpack(deep), std::runtime_error);
}

TEST_CASE("PeerFramer chunks match peerjs util.chunk") {
  const auto& chunking = orderedgoldens().at("chunking");
  mediapipe::PeerFramer framer;
  const auto frames = framer.frame(chunking.at("value"));
  const auto& want = chunking.at("chunks");
  REQUIRE(frames.size() == want.size());
  for (size_t i = 0; i < frames.size(); ++i) {
    CHECK(tohex(frames[i]) == want[i].get<std::string>());
  }
  CHECK(framer.frame(BpValue{{"type", "small"}}).size() == 1);
}

TEST_CASE("PeerReassembler rebuilds JS chunks and handles close") {
  const auto& chunking = orderedgoldens().at("chunking");
  mediapipe::PeerReassembler reassembler;
  const auto& chunks = chunking.at("chunks");
  REQUIRE(chunks.size() >= 2);
  for (size_t i = chunks.size(); i-- > 1;) {
    CHECK_FALSE(reassembler.feed(fromhex(chunks[i].get<std::string>()))
                    .message.has_value());
  }
  const auto done = reassembler.feed(fromhex(chunks[0].get<std::string>()));
  REQUIRE(done.message.has_value());
  CHECK(*done.message == chunking.at("value"));

  const auto close = reassembler.feed(
      fromhex(orderedgoldens().at("peerclose").get<std::string>()));
  CHECK(close.close);
  CHECK(tohex(mediapipe::peerclosemessage()) ==
        orderedgoldens().at("peerclose").get<std::string>());
}

TEST_CASE("PeerReassembler bounds chunk sets") {
  mediapipe::PeerReassembler reassembler(4, 1);
  const auto envelope = [](uint64_t id, uint64_t n, uint64_t total) {
    BpValue v = BpValue::object();
    v["__peerData"] = id;
    v["n"] = n;
    v["data"] = BpValue::binary(std::vector<uint8_t>{1});
    v["total"] = total;
    return mediapipe::bppack(v);
  };
  CHECK_THROWS(reassembler.feed(envelope(1, 0, 5)));
  CHECK_THROWS(reassembler.feed(envelope(1, 3, 2)));
  CHECK_FALSE(reassembler.feed(envelope(1, 0, 2)).message.has_value());
  CHECK_THROWS(reassembler.feed(envelope(2, 0, 2)));
}
