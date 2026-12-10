#include "media/testpattern.h"

#include <cmath>
#include <stdexcept>

#include <opus/opus.h>
#include <wels/codec_api.h>

namespace mediapipe {

namespace {

struct Yuv {
  uint8_t y, u, v;
};

// BT.601 limited-range SMPTE bars.
const Yuv BARS[8] = {{235, 128, 128}, {210, 16, 146},  {170, 166, 16},
                     {145, 54, 34},   {106, 202, 222}, {81, 90, 240},
                     {41, 240, 110},  {16, 128, 128}};

ISVCEncoder* createencoder() {
  ISVCEncoder* encoder = nullptr;
  if (WelsCreateSVCEncoder(&encoder) != 0 || !encoder) {
    throw std::runtime_error("openh264: WelsCreateSVCEncoder failed");
  }
  SEncParamExt param;
  encoder->GetDefaultParams(&param);
  param.iUsageType = CAMERA_VIDEO_REAL_TIME;
  param.iPicWidth = BOARDTV_WIDTH;
  param.iPicHeight = BOARDTV_HEIGHT;
  param.iTargetBitrate = BOARDTV_BITRATE_BPS;
  param.iMaxBitrate = BOARDTV_BITRATE_BPS * 3 / 2;
  param.iRCMode = RC_BITRATE_MODE;
  param.fMaxFrameRate = static_cast<float>(BOARDTV_FPS);
  param.uiIntraPeriod = BOARDTV_FPS * 2;
  param.eSpsPpsIdStrategy = CONSTANT_ID;
  param.iEntropyCodingModeFlag = 0;
  param.bEnableFrameSkip = false;
  param.iMultipleThreadIdc = 1;
  param.iSpatialLayerNum = 1;
  param.sSpatialLayers[0].iVideoWidth = BOARDTV_WIDTH;
  param.sSpatialLayers[0].iVideoHeight = BOARDTV_HEIGHT;
  param.sSpatialLayers[0].fFrameRate = static_cast<float>(BOARDTV_FPS);
  param.sSpatialLayers[0].iSpatialBitrate = BOARDTV_BITRATE_BPS;
  param.sSpatialLayers[0].iMaxSpatialBitrate = BOARDTV_BITRATE_BPS * 3 / 2;
  param.sSpatialLayers[0].uiProfileIdc = PRO_BASELINE;
  param.sSpatialLayers[0].sSliceArgument.uiSliceMode = SM_SINGLE_SLICE;
  if (encoder->InitializeExt(&param) != 0) {
    WelsDestroySVCEncoder(encoder);
    throw std::runtime_error("openh264: InitializeExt failed");
  }
  int format = videoFormatI420;
  encoder->SetOption(ENCODER_OPTION_DATAFORMAT, &format);
  return encoder;
}

void drawframe(std::vector<uint8_t>& i420, int frame) {
  const int w = BOARDTV_WIDTH;
  const int h = BOARDTV_HEIGHT;
  uint8_t* py = i420.data();
  uint8_t* pu = py + w * h;
  uint8_t* pv = pu + (w / 2) * (h / 2);
  const int barw = w / 8;
  const int shift = (frame * 4) % w;
  const int sweep = (frame * 8) % w;
  const bool flash = (frame % BOARDTV_FPS) < 3;
  for (int y = 0; y < h; ++y) {
    for (int x = 0; x < w; ++x) {
      const Yuv& c = BARS[((x + shift) % w) / barw % 8];
      uint8_t luma = c.y;
      if (x >= sweep && x < sweep + 12) {
        luma = 235;
      }
      if (flash && y < 40 && x < 40) {
        luma = 235;
      }
      py[y * w + x] = luma;
    }
  }
  for (int y = 0; y < h / 2; ++y) {
    for (int x = 0; x < w / 2; ++x) {
      const Yuv& c = BARS[((x * 2 + shift) % w) / barw % 8];
      pu[y * (w / 2) + x] = c.u;
      pv[y * (w / 2) + x] = c.v;
    }
  }
}

} // namespace

TestPatternSource::TestPatternSource() = default;

TestPatternSource::~TestPatternSource() {
  stop_ = true;
  if (video_.joinable()) {
    video_.join();
  }
  if (audio_.joinable()) {
    audio_.join();
  }
}

int TestPatternSource::subscribe(OnVideo onvideo, OnAudio onaudio) {
  std::lock_guard<std::mutex> lock(mu_);
  const int id = nextid_++;
  subscribers_[id] = Subscriber{std::move(onvideo), std::move(onaudio)};
  keyframe_ = true;
  ensurerunning();
  return id;
}

void TestPatternSource::unsubscribe(int id) {
  std::lock_guard<std::mutex> lock(mu_);
  subscribers_.erase(id);
}

void TestPatternSource::requestkeyframe() { keyframe_ = true; }

void TestPatternSource::ensurerunning() {
  if (running_) {
    return;
  }
  running_ = true;
  epoch_ = std::chrono::steady_clock::now();
  video_ = std::thread([this]() { videoloop(); });
  audio_ = std::thread([this]() { audioloop(); });
}

void TestPatternSource::videoloop() {
  ISVCEncoder* encoder = createencoder();
  std::vector<uint8_t> i420(BOARDTV_WIDTH * BOARDTV_HEIGHT * 3 / 2);
  SSourcePicture pic{};
  pic.iColorFormat = videoFormatI420;
  pic.iPicWidth = BOARDTV_WIDTH;
  pic.iPicHeight = BOARDTV_HEIGHT;
  pic.iStride[0] = BOARDTV_WIDTH;
  pic.iStride[1] = BOARDTV_WIDTH / 2;
  pic.iStride[2] = BOARDTV_WIDTH / 2;
  pic.pData[0] = i420.data();
  pic.pData[1] = i420.data() + BOARDTV_WIDTH * BOARDTV_HEIGHT;
  pic.pData[2] = pic.pData[1] + (BOARDTV_WIDTH / 2) * (BOARDTV_HEIGHT / 2);
  for (int frame = 0; !stop_; ++frame) {
    const auto due =
        epoch_ + std::chrono::microseconds(static_cast<int64_t>(frame) *
                                           1000000 / BOARDTV_FPS);
    std::this_thread::sleep_until(due);
    drawframe(i420, frame);
    if (keyframe_.exchange(false)) {
      encoder->ForceIntraFrame(true);
    }
    const MediaClock at(static_cast<double>(frame) / BOARDTV_FPS);
    pic.uiTimeStamp = static_cast<long long>(at.count() * 1000.0);
    SFrameBSInfo info{};
    if (encoder->EncodeFrame(&pic, &info) != cmResultSuccess ||
        info.eFrameType == videoFrameTypeSkip) {
      continue;
    }
    MediaBytes au;
    for (int layer = 0; layer < info.iLayerNum; ++layer) {
      const SLayerBSInfo& bs = info.sLayerInfo[layer];
      int size = 0;
      for (int nal = 0; nal < bs.iNalCount; ++nal) {
        size += bs.pNalLengthInByte[nal];
      }
      au.insert(au.end(), bs.pBsBuf, bs.pBsBuf + size);
    }
    std::vector<OnVideo> sinks;
    {
      std::lock_guard<std::mutex> lock(mu_);
      for (const auto& entry : subscribers_) {
        sinks.push_back(entry.second.onvideo);
      }
    }
    for (const auto& sink : sinks) {
      sink(au, at);
    }
  }
  encoder->Uninitialize();
  WelsDestroySVCEncoder(encoder);
}

void TestPatternSource::audioloop() {
  int error = 0;
  OpusEncoder* encoder = opus_encoder_create(OPUS_RATE, OPUS_CHANNELS,
                                             OPUS_APPLICATION_AUDIO, &error);
  if (error != OPUS_OK || !encoder) {
    throw std::runtime_error("opus_encoder_create failed");
  }
  opus_encoder_ctl(encoder, OPUS_SET_BITRATE(128000));
  std::vector<opus_int16> pcm(OPUS_FRAME_SAMPLES * OPUS_CHANNELS);
  std::vector<unsigned char> packet(4000);
  const double twopi = 6.283185307179586;
  int64_t sample = 0;
  for (int64_t frame = 0; !stop_; ++frame) {
    const auto due =
        epoch_ + std::chrono::microseconds(frame * OPUS_FRAME_SAMPLES *
                                           1000000 / OPUS_RATE);
    std::this_thread::sleep_until(due);
    for (int i = 0; i < OPUS_FRAME_SAMPLES; ++i, ++sample) {
      const int64_t insecond = sample % OPUS_RATE;
      const bool beep = insecond < OPUS_RATE / 10;
      const double hz = beep ? 880.0 : 440.0;
      const double amp = beep ? 0.3 : 0.15;
      const double t = static_cast<double>(sample) / OPUS_RATE;
      const auto value =
          static_cast<opus_int16>(std::sin(twopi * hz * t) * amp * 32767.0);
      pcm[i * 2] = value;
      pcm[i * 2 + 1] = value;
    }
    const int bytes =
        opus_encode(encoder, pcm.data(), OPUS_FRAME_SAMPLES, packet.data(),
                    static_cast<opus_int32>(packet.size()));
    if (bytes <= 0) {
      continue;
    }
    const MediaBytes out(packet.begin(), packet.begin() + bytes);
    const MediaClock at(static_cast<double>(frame * OPUS_FRAME_SAMPLES) /
                        OPUS_RATE);
    std::vector<OnAudio> sinks;
    {
      std::lock_guard<std::mutex> lock(mu_);
      for (const auto& entry : subscribers_) {
        sinks.push_back(entry.second.onaudio);
      }
    }
    for (const auto& sink : sinks) {
      sink(out, at);
    }
  }
  opus_encoder_destroy(encoder);
}

} // namespace mediapipe
