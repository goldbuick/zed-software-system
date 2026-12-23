#pragma once

struct AVFrame;
struct SwsContext;

namespace mediapipe {

// Rebuild or reuse a swscale context for one decoded frame. Deprecated JPEG
// formats (yuvj*) are mapped to planar YUV and the source range / colorspace
// are applied so swscale does not warn and full-range covers stay correct.
SwsContext* swsgetcached(SwsContext* existing, const AVFrame* frame, int dstw,
                         int dsth, int dstformat, int flags);

} // namespace mediapipe
