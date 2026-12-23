#pragma once

#include <chrono>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>

namespace mediapipe {

// Board TV encode shape (D3): 640x420 @ 30 fps, ~3000 kbps; keep in lockstep
// with BOARD_TV_COMPOSITOR_* in zss/feature/mediapipe/constants.ts.
const int BOARDTV_WIDTH = 640;
const int BOARDTV_HEIGHT = 420;
const int BOARDTV_FPS = 30;
const int BOARDTV_BITRATE_BPS = 3000000;
const int OPUS_RATE = 48000;
const int OPUS_CHANNELS = 2;
const int OPUS_FRAME_SAMPLES = 960;

using MediaBytes = std::vector<uint8_t>;
using MediaClock = std::chrono::duration<double>;
using MediaSink = std::function<void(const MediaBytes&, MediaClock)>;

// One encoder pair fanned out to every board TV call. Video sinks get
// Annex-B H264 access units; audio sinks get 20 ms opus packets.
class BoardTvSource {
public:
  virtual ~BoardTvSource() = default;
  virtual int subscribe(MediaSink onvideo, MediaSink onaudio) = 0;
  virtual void unsubscribe(int id) = 0;
  virtual void requestkeyframe() = 0;
};

// Cafe broadcast capture (1280x720 egress canvas, rtmpargs.ts stream size).
const int BROADCAST_WIDTH = 1280;
const int BROADCAST_HEIGHT = 720;

// Depacketized broadcast media, called on libdatachannel threads. Video is
// one Annex-B H264 access unit; audio is one opus packet for the index-th
// audio m-line (metadata.audiotracks order).
class BroadcastSink {
public:
  virtual ~BroadcastSink() = default;
  virtual void onbroadcastvideo(const std::string& connectionid,
                                const uint8_t* data, size_t size) = 0;
  virtual void onbroadcastvideoloss(const std::string& connectionid) = 0;
  virtual void onbroadcastaudio(const std::string& connectionid, int index,
                                const uint8_t* data, size_t size) = 0;
};

} // namespace mediapipe
