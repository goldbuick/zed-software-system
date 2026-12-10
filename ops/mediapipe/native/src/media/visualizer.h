#pragma once

#include <string>
#include <vector>

struct NVGcontext;

namespace mediapipe {

class Analyser;

const char* const VIZ_PRESET_CLASSICBARS = "classicbars";
const char* const VIZ_PRESET_CLASSICSCOPE = "classicscope";
const char* const VIZ_PRESET_MILKDROP_PREFIX = "milkdrop:";

// visualizer.ts PRESET_POOL: bars and scope weighted 3x each, then every
// milkdrop preset id once.
std::vector<std::string>
vizpresetpool(const std::vector<std::string>& milkdrop);
std::string pickrandompreset(const std::vector<std::string>& pool);
// pickpreset.ts pickotherrandompreset.
std::string pickotherrandompreset(const std::vector<std::string>& pool,
                                  const std::string& currentid);
// formatpresetlabel: classic bars / classic scope / milkdrop name.
std::string formatpresetlabel(const std::string& id);
// Preset name for a `milkdrop:` id, empty for classic presets.
std::string milkdropname(const std::string& id);

// contrastblit.ts blitvizcontrast: background, cover-fit artwork, then the
// milkdrop frame (NanoVG image, BOARDTV size) translucent over artwork.
void drawmilkdropframe(NVGcontext* vg, int milkdrop, int artwork,
                       int artworkwidth, int artworkheight);

// Canvas-2D presets (classicbars.ts / classicscope.ts) drawn with NanoVG.
class ClassicVisualizer {
public:
  void reset();
  // artwork is a NanoVG image (0 for none) of artworkwidth x artworkheight.
  void draw(NVGcontext* vg, const std::string& preset, Analyser& analyser,
            int artwork, int artworkwidth, int artworkheight);

private:
  std::vector<float> peaks_;
  std::vector<float> decay_;
  std::vector<uint8_t> freq_;
  std::vector<uint8_t> time_;
};

} // namespace mediapipe
