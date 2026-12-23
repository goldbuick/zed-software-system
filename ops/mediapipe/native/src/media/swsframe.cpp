#include "media/swsframe.h"

extern "C" {
#include <libavutil/frame.h>
#include <libavutil/pixfmt.h>
#include <libswscale/swscale.h>
}

namespace mediapipe {

namespace {

AVPixelFormat swsformat(AVPixelFormat format, int* jpegrange) {
  switch (format) {
  case AV_PIX_FMT_YUVJ420P:
    *jpegrange = 1;
    return AV_PIX_FMT_YUV420P;
  case AV_PIX_FMT_YUVJ422P:
    *jpegrange = 1;
    return AV_PIX_FMT_YUV422P;
  case AV_PIX_FMT_YUVJ444P:
    *jpegrange = 1;
    return AV_PIX_FMT_YUV444P;
  case AV_PIX_FMT_YUVJ440P:
    *jpegrange = 1;
    return AV_PIX_FMT_YUV440P;
  case AV_PIX_FMT_YUVJ411P:
    *jpegrange = 1;
    return AV_PIX_FMT_YUV411P;
  default:
    return format;
  }
}

int swscolorspace(AVColorSpace colorspace) {
  switch (colorspace) {
  case AVCOL_SPC_BT709:
    return SWS_CS_ITU709;
  case AVCOL_SPC_FCC:
    return SWS_CS_FCC;
  case AVCOL_SPC_SMPTE240M:
    return SWS_CS_SMPTE240M;
  case AVCOL_SPC_BT2020_NCL:
  case AVCOL_SPC_BT2020_CL:
    return SWS_CS_BT2020;
  case AVCOL_SPC_BT470BG:
  case AVCOL_SPC_SMPTE170M:
    return SWS_CS_ITU601;
  default:
    return SWS_CS_DEFAULT;
  }
}

} // namespace

SwsContext* swsgetcached(SwsContext* existing, const AVFrame* frame, int dstw,
                         int dsth, int dstformat, int flags) {
  int jpegrange = 0;
  const AVPixelFormat srcformat =
      swsformat(AVPixelFormat(frame->format), &jpegrange);
  SwsContext* sws = sws_getCachedContext(
      existing, frame->width, frame->height, srcformat, dstw, dsth,
      AVPixelFormat(dstformat), flags, nullptr, nullptr, nullptr);
  if (!sws) {
    return nullptr;
  }
  const int srcrange =
      jpegrange || frame->color_range == AVCOL_RANGE_JPEG ? 1 : 0;
  const int* srccoeffs = sws_getCoefficients(swscolorspace(frame->colorspace));
  const bool dstrgb = dstformat == AV_PIX_FMT_RGBA ||
                      dstformat == AV_PIX_FMT_RGB24 ||
                      dstformat == AV_PIX_FMT_BGRA;
  const int* dstcoeffs =
      sws_getCoefficients(dstrgb ? SWS_CS_DEFAULT : SWS_CS_ITU709);
  // RGB destinations are full range; YUV destinations stay limited range.
  sws_setColorspaceDetails(sws, srccoeffs, srcrange, dstcoeffs, dstrgb ? 1 : 0,
                           0, 1 << 16, 1 << 16);
  return sws;
}

} // namespace mediapipe
