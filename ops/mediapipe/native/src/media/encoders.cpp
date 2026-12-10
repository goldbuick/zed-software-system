#include "media/encoders.h"

#include <stdexcept>

#include <opus/opus.h>
#include <wels/codec_api.h>

namespace mediapipe {

namespace {

const int OPUS_BITRATE_BPS = 128000;
const size_t OPUS_MAX_PACKET = 4000;

} // namespace

H264Encoder::H264Encoder() {
  if (WelsCreateSVCEncoder(&encoder_) != 0 || !encoder_) {
    throw std::runtime_error("openh264: WelsCreateSVCEncoder failed");
  }
  SEncParamExt param;
  encoder_->GetDefaultParams(&param);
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
  if (encoder_->InitializeExt(&param) != 0) {
    WelsDestroySVCEncoder(encoder_);
    throw std::runtime_error("openh264: InitializeExt failed");
  }
  int format = videoFormatI420;
  encoder_->SetOption(ENCODER_OPTION_DATAFORMAT, &format);
}

H264Encoder::~H264Encoder() {
  encoder_->Uninitialize();
  WelsDestroySVCEncoder(encoder_);
}

MediaBytes H264Encoder::encode(const uint8_t* i420, MediaClock at,
                               bool forcekeyframe) {
  SSourcePicture pic{};
  pic.iColorFormat = videoFormatI420;
  pic.iPicWidth = BOARDTV_WIDTH;
  pic.iPicHeight = BOARDTV_HEIGHT;
  pic.iStride[0] = BOARDTV_WIDTH;
  pic.iStride[1] = BOARDTV_WIDTH / 2;
  pic.iStride[2] = BOARDTV_WIDTH / 2;
  pic.pData[0] = const_cast<uint8_t*>(i420);
  pic.pData[1] = pic.pData[0] + BOARDTV_WIDTH * BOARDTV_HEIGHT;
  pic.pData[2] = pic.pData[1] + (BOARDTV_WIDTH / 2) * (BOARDTV_HEIGHT / 2);
  pic.uiTimeStamp = static_cast<long long>(at.count() * 1000.0);
  if (forcekeyframe) {
    encoder_->ForceIntraFrame(true);
  }
  SFrameBSInfo info{};
  MediaBytes au;
  if (encoder_->EncodeFrame(&pic, &info) != cmResultSuccess ||
      info.eFrameType == videoFrameTypeSkip) {
    return au;
  }
  for (int layer = 0; layer < info.iLayerNum; ++layer) {
    const SLayerBSInfo& bs = info.sLayerInfo[layer];
    int size = 0;
    for (int nal = 0; nal < bs.iNalCount; ++nal) {
      size += bs.pNalLengthInByte[nal];
    }
    au.insert(au.end(), bs.pBsBuf, bs.pBsBuf + size);
  }
  return au;
}

OpusFrameEncoder::OpusFrameEncoder() : packet_(OPUS_MAX_PACKET) {
  int error = 0;
  encoder_ = opus_encoder_create(OPUS_RATE, OPUS_CHANNELS,
                                 OPUS_APPLICATION_AUDIO, &error);
  if (error != OPUS_OK || !encoder_) {
    throw std::runtime_error("opus_encoder_create failed");
  }
  opus_encoder_ctl(encoder_, OPUS_SET_BITRATE(OPUS_BITRATE_BPS));
}

OpusFrameEncoder::~OpusFrameEncoder() { opus_encoder_destroy(encoder_); }

MediaBytes OpusFrameEncoder::encode(const int16_t* pcm) {
  const int bytes =
      opus_encode(encoder_, pcm, OPUS_FRAME_SAMPLES, packet_.data(),
                  static_cast<opus_int32>(packet_.size()));
  if (bytes <= 0) {
    return {};
  }
  return MediaBytes(packet_.begin(), packet_.begin() + bytes);
}

int MediaFanout::subscribe(MediaSink onvideo, MediaSink onaudio) {
  std::lock_guard<std::mutex> lock(mu_);
  const int id = nextid_++;
  subscribers_[id] = Subscriber{std::move(onvideo), std::move(onaudio)};
  keyframe_ = true;
  return id;
}

size_t MediaFanout::unsubscribe(int id) {
  std::lock_guard<std::mutex> lock(mu_);
  subscribers_.erase(id);
  return subscribers_.size();
}

size_t MediaFanout::count() {
  std::lock_guard<std::mutex> lock(mu_);
  return subscribers_.size();
}

void MediaFanout::sendvideo(const MediaBytes& au, MediaClock at) {
  std::vector<MediaSink> sinks;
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

void MediaFanout::sendaudio(const MediaBytes& packet, MediaClock at) {
  std::vector<MediaSink> sinks;
  {
    std::lock_guard<std::mutex> lock(mu_);
    for (const auto& entry : subscribers_) {
      sinks.push_back(entry.second.onaudio);
    }
  }
  for (const auto& sink : sinks) {
    sink(packet, at);
  }
}

} // namespace mediapipe
