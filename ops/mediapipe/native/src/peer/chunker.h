#pragma once

#include <cstdint>
#include <map>
#include <optional>
#include <vector>

#include "peer/binarypack.h"

namespace mediapipe {

// PeerJS BinaryPack DataConnection framing (peerjs 1.5.5 BinaryPackChunker).
const size_t PEER_CHUNKED_MTU = 16300;

class PeerFramer {
public:
  // Packs value; payloads over the MTU become `{__peerData, n, data, total}`.
  std::vector<BpBytes> frame(const BpValue& value);

private:
  uint32_t datacount = 1;
};

struct PeerReceived {
  bool close = false;
  std::optional<BpValue> message;
};

class PeerReassembler {
public:
  // Bounds a single reassembled message (chunks * MTU) and open chunk sets.
  explicit PeerReassembler(size_t maxchunks = 4096, size_t maxpending = 8)
      : maxchunks(maxchunks), maxpending(maxpending) {}

  // One DataChannel message in; a full message, a close, or nothing yet.
  PeerReceived feed(const uint8_t* data, size_t length);
  PeerReceived feed(const BpBytes& data) {
    return feed(data.data(), data.size());
  }

private:
  struct Pending {
    uint64_t total = 0;
    uint64_t count = 0;
    std::vector<BpBytes> parts;
  };
  size_t maxchunks;
  size_t maxpending;
  std::map<uint64_t, Pending> pending;

  PeerReceived chunk(const BpValue& envelope);
};

BpBytes peerclosemessage();

} // namespace mediapipe
