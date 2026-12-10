#pragma once

#include <string>
#include <vector>

struct NVGcontext;

namespace mediapipe {

class Analyser;

const char* const VIZ_PRESET_CLASSICBARS = "classicbars";
const char* const VIZ_PRESET_CLASSICSCOPE = "classicscope";

// visualizer.ts PRESET_POOL (bars and scope weighted 3x each).
const std::vector<std::string>& vizpresetpool();
std::string pickrandompreset();
// pickpreset.ts pickotherrandompreset.
std::string pickotherrandompreset(const std::string& currentid);
// formatpresetlabel: classic bars / classic scope / milkdrop name.
std::string formatpresetlabel(const std::string& id);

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
