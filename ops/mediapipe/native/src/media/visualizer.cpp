#include "media/visualizer.h"

#include <algorithm>
#include <cmath>
#include <random>

#include <nanovg.h>

#include "media/analyser.h"
#include "media/mediatypes.h"

namespace mediapipe {

namespace {

const int VIZ_BAR_COUNT = 48;
const int W = BOARDTV_WIDTH;
const int H = BOARDTV_HEIGHT;

NVGcolor hex(unsigned rgb, float alpha = 1.0f) {
  return nvgRGBAf(float((rgb >> 16) & 0xff) / 255.0f,
                  float((rgb >> 8) & 0xff) / 255.0f, float(rgb & 0xff) / 255.0f,
                  alpha);
}

const unsigned VIZ_BG = 0x0a0a12;
const unsigned VIZ_GREEN = 0x00ff41;
const unsigned VIZ_CYAN = 0x00e5ff;
const unsigned VIZ_MAGENTA = 0xff00aa;

std::mt19937& rng() {
  static std::mt19937 gen{std::random_device{}()};
  return gen;
}

void fillrect(NVGcontext* vg, float x, float y, float w, float h,
              NVGcolor color) {
  nvgBeginPath(vg);
  nvgRect(vg, x, y, w, h);
  nvgFillColor(vg, color);
  nvgFill(vg);
}

// vizshared.ts drawartwork: cover-fit underlay.
void drawartwork(NVGcontext* vg, int image, int iw, int ih) {
  if (!image || iw <= 0 || ih <= 0) {
    return;
  }
  const float scale = std::max(float(W) / iw, float(H) / ih);
  const float dw = iw * scale;
  const float dh = ih * scale;
  const float dx = (W - dw) / 2;
  const float dy = (H - dh) / 2;
  nvgBeginPath(vg);
  nvgRect(vg, 0, 0, W, H);
  nvgFillPaint(vg, nvgImagePattern(vg, dx, dy, dw, dh, 0, image, 1.0f));
  nvgFill(vg);
}

void drawscanlines(NVGcontext* vg) {
  nvgBeginPath(vg);
  for (int y = 0; y < H; y += 3) {
    nvgRect(vg, 0, float(y), W, 1);
  }
  nvgFillColor(vg, nvgRGBAf(1, 1, 1, 0.02f));
  nvgFill(vg);
}

} // namespace

const std::vector<std::string>& vizpresetpool() {
  static const std::vector<std::string> pool = {
      VIZ_PRESET_CLASSICBARS,  VIZ_PRESET_CLASSICBARS,  VIZ_PRESET_CLASSICBARS,
      VIZ_PRESET_CLASSICSCOPE, VIZ_PRESET_CLASSICSCOPE, VIZ_PRESET_CLASSICSCOPE,
  };
  return pool;
}

std::string pickrandompreset() {
  const auto& pool = vizpresetpool();
  return pool[std::uniform_int_distribution<size_t>(0, pool.size() - 1)(rng())];
}

std::string pickotherrandompreset(const std::string& currentid) {
  const auto& pool = vizpresetpool();
  if (pool.size() == 1) {
    return pool[0];
  }
  for (int attempt = 0; attempt < 12; ++attempt) {
    const std::string next = pickrandompreset();
    if (next != currentid) {
      return next;
    }
  }
  return pickrandompreset();
}

std::string formatpresetlabel(const std::string& id) {
  if (id == VIZ_PRESET_CLASSICBARS) {
    return "classic bars";
  }
  if (id == VIZ_PRESET_CLASSICSCOPE) {
    return "classic scope";
  }
  const std::string prefix = "milkdrop:";
  if (id.rfind(prefix, 0) == 0) {
    return id.substr(prefix.size());
  }
  return id;
}

void ClassicVisualizer::reset() {
  peaks_.assign(VIZ_BAR_COUNT, 0.0f);
  decay_.assign(VIZ_BAR_COUNT, 0.0f);
}

void ClassicVisualizer::draw(NVGcontext* vg, const std::string& preset,
                             Analyser& analyser, int artwork, int artworkwidth,
                             int artworkheight) {
  if (peaks_.size() != size_t(VIZ_BAR_COUNT)) {
    reset();
  }
  const bool bars = preset == VIZ_PRESET_CLASSICBARS;
  fillrect(vg, 0, 0, W, H, hex(VIZ_BG));
  drawartwork(vg, artwork, artworkwidth, artworkheight);
  drawscanlines(vg);

  // drawmirroredbars
  analyser.bytefrequency(freq_);
  const int top = bars ? 12 : 8;
  const int bottom = int(std::floor(H * (bars ? 0.62 : 0.22)));
  const int maxh = bottom - top;
  const int step = int(freq_.size()) / VIZ_BAR_COUNT;
  const int center = W / 2;
  const int barw = std::max(3, (center - 24) / VIZ_BAR_COUNT - 1);
  for (int i = 0; i < VIZ_BAR_COUNT; ++i) {
    int sum = 0;
    for (int j = 0; j < step; ++j) {
      sum += freq_[size_t(i * step + j)];
    }
    const double avg = double(sum) / step / 255.0;
    const float h = float(std::max(2, int(std::floor(avg * maxh))));
    float& peak = peaks_[size_t(i)];
    float& decay = decay_[size_t(i)];
    if (h > peak) {
      peak = h;
      decay = 1;
    } else {
      decay = std::max(0.0f, decay - 0.04f);
      peak = std::max(h, peak - 2 * decay);
    }
    const float leftx = float(center - 16 - (i + 1) * (barw + 1));
    const float rightx = float(center + 16 + i * (barw + 1));
    fillrect(vg, leftx, bottom - h, float(barw), h, hex(VIZ_GREEN));
    fillrect(vg, rightx, bottom - h, float(barw), h, hex(VIZ_CYAN));
    if (peak > h + 2) {
      fillrect(vg, leftx, bottom - peak, float(barw), 2, hex(VIZ_MAGENTA));
      fillrect(vg, rightx, bottom - peak, float(barw), 2, hex(VIZ_MAGENTA));
    }
  }

  // drawscopeline
  analyser.bytetimedomain(time_);
  const int scopetop =
      bars ? int(std::floor(H * 0.68)) : int(std::floor(H * 0.24));
  const int scopeheight =
      bars ? H - int(std::floor(H * 0.68)) - 12 : int(std::floor(H * 0.7));
  const float mid = scopetop + scopeheight / 2.0f;
  nvgBeginPath(vg);
  for (size_t i = 0; i < time_.size(); ++i) {
    const float x = float(i) / float(time_.size() - 1) * (W - 24) + 12;
    const float v = (float(time_[i]) - 128.0f) / 128.0f;
    const float y = mid + v * (scopeheight * 0.42f);
    if (i == 0) {
      nvgMoveTo(vg, x, y);
    } else {
      nvgLineTo(vg, x, y);
    }
  }
  nvgLineJoin(vg, NVG_MITER);
  nvgLineCap(vg, NVG_BUTT);
  nvgStrokeWidth(vg, bars ? 2.0f : 3.0f);
  nvgStrokeColor(vg, hex(VIZ_GREEN));
  nvgStroke(vg);
  nvgStrokeColor(vg, hex(VIZ_CYAN, 0.35f));
  nvgStroke(vg);
}

} // namespace mediapipe
