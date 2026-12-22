/**
 * ZSS DaisySP synth — see zss/README.md for module map.
 */
#ifdef __arm__
#undef __arm__
#endif

#include "zss_internal.h"

namespace zss_daisy {

// --- Serial FX inserts; vibrato is pitch-only, not in the chain ---

constexpr int kFxCoefRecomputeTicks = 32;
constexpr float kFxCoefCutoffEps = 0.01f;
constexpr float kAutowahQ = 2.f;
constexpr float kAutowahScaleExp = 0.5f;
/** Echo keeps this much dry even at wet 1 so the same #echo knob stays drier.
 */
constexpr float kEchoDryFloor = 0.15f;

float reverbscfeedbackfromdecay(float decay) {
  if (decay <= 0.05f) {
    decay = 2.5f;
  }
  decay = clampf(decay, 0.2f, 12.f);
  // Maxi/Tone reference curve (was hotter Daisy curve capped at 0.98).
  const float fb = 0.58f + (1.f - std::exp(-decay / 5.5f)) * 0.14f;
  return std::min(fb, 0.72f);
}

void initreverbgroup(ZssFxGroup& fx, float sr) {
  fx.reverbsc.Init(sr);
  fx.reverbsc.SetLpFreq(kReverbScLpHz);
  fx.reverbsc.SetFeedback(reverbscfeedbackfromdecay(2.5f));
  fx.rev_predelay_fb = 0.f;
  fx.rev_predelay_len = 0;
  fx.rev_predelay_line.setlen(1);
}

void refreshfxderived(int group) {
  ZssFxGroup& fx = g_engine.fx[group];
  float delaysec = fxparam(group, kFxEchoDelay);
  if (delaysec <= 0.0001f) {
    delaysec = 0.22f;
  }
  fx.echo_delay =
      std::max(1, static_cast<int>(delaysec * g_engine.sample_rate + 0.5f));
  if (fx.echo_delay >= kEchoBufLen) {
    fx.echo_delay = kEchoBufLen - 1;
  }
  fx.echo_feedback = clampf(fxparam(group, kFxEchoFeedback), 0.f, 0.95f);
  fx.echo_line.SetDelay(static_cast<float>(fx.echo_delay));
  float decay = fxparam(group, kFxReverbDecay);
  fx.reverbsc.SetFeedback(reverbscfeedbackfromdecay(decay));
  float pd = fxparam(group, kFxReverbPredelay);
  int pdlen =
      pd <= 0.0001f
          ? 0
          : std::max(1, static_cast<int>(pd * g_engine.sample_rate + 0.5f));
  if (pdlen != fx.rev_predelay_len) {
    fx.rev_predelay_len = pdlen;
    if (pdlen <= 0) {
      fx.rev_predelay_line.setlen(1);
    } else {
      fx.rev_predelay_line.setlen(pdlen);
    }
    fx.rev_predelay_fb = 0.f;
  }
}

float fxfcrush(float x, int group) {
  ZssFxGroup& fx = g_engine.fx[group];
  int rate = static_cast<int>(fxparam(group, kFxFcRate) + 0.5f);
  if (rate <= 1) {
    rate = 1;
  }
  fx.fcrush_counter++;
  if (fx.fcrush_counter >= rate) {
    fx.fcrush_counter = 0;
    fx.fcrush_held = x;
  }
  return fx.fcrush_held;
}

float fxecho(float x, int group) {
  ZssFxGroup& fx = g_engine.fx[group];
  float delayed = fx.echo_line.Read();
  float input = x + delayed * fx.echo_feedback;
  fx.echo_line.Write(input);
  return delayed;
}

float fxreverbinput(float x, int group) {
  ZssFxGroup& fx = g_engine.fx[group];
  if (fx.rev_predelay_len <= 0) {
    return x;
  }
  const float pdin = x + fx.rev_predelay_fb * 0.35f;
  const float pdout = fx.rev_predelay_line.dl(pdin, 0.35f);
  fx.rev_predelay_fb = pdout;
  return pdout;
}

float fxreverb(float x, int group) {
  ZssFxGroup& fx = g_engine.fx[group];
  const float src = fxreverbinput(x, group);
  float outl = 0.f;
  float outr = 0.f;
  if (fx.reverbsc.Process(src, src, &outl, &outr) != 0) {
    return 0.f;
  }
  const float wet = (outl + outr) * 0.5f;
  return std::tanh(wet * kReverbPostGain);
}

static const char* autofiltertypename(float typeidval) {
  int id = static_cast<int>(typeidval + 0.5f);
  switch (id) {
  case 1:
    return "highpass";
  case 2:
    return "bandpass";
  case 3:
    return "lowshelf";
  case 4:
    return "highshelf";
  case 5:
    return "peaking";
  case 6:
    return "notch";
  case 7:
    return "allpass";
  default:
    return "lowpass";
  }
}

float fxautofilterbus(float x, int group) {
  if (!std::isfinite(x)) {
    return 0.f;
  }
  ZssFxGroup& fx = g_engine.fx[group];
  float freq = fxparam(group, kFxAutofilterFreq);
  if (freq <= 0.f) {
    freq = 3.f;
  }
  float depth = fxparam(group, kFxAutofilterDepth);
  if (depth <= 0.f) {
    depth = 0.5f;
  }
  float base = fxparam(group, kFxAutofilterBase);
  if (base <= 0.f) {
    base = 200.f;
  }
  float oct = fxparam(group, kFxAutofilterOct);
  if (oct <= 0.f) {
    oct = 5.f;
  }
  float q = fxparam(group, kFxAutofilterQ);
  if (q <= 0.f) {
    q = 1.f;
  }
  const char* typename_ = autofiltertypename(fxparam(group, kFxAutofilterType));

  float lfo = std::sin(fx.autofilter_phase);
  fx.autofilter_phase += (kTwoPi * freq) / g_engine.sample_rate;
  if (fx.autofilter_phase >= kTwoPi) {
    fx.autofilter_phase -= kTwoPi;
  }

  float maxhz = base * std::pow(2.f, oct);
  if (maxhz > g_engine.sample_rate * 0.5f) {
    maxhz = g_engine.sample_rate * 0.5f;
  }
  float unipolar = (lfo * depth + 1.f) * 0.5f;
  float cutoff = base + (maxhz - base) * unipolar;
  if (cutoff < 20.f) {
    cutoff = 20.f;
  }

  fx.autofilter_coef_tick++;
  bool due = fx.autofilter_coef_tick >= kFxCoefRecomputeTicks;
  bool changed = fx.autofilter_coef_cutoff <= 0.f ||
                 std::fabs(cutoff - fx.autofilter_coef_cutoff) /
                         fx.autofilter_coef_cutoff >
                     kFxCoefCutoffEps;
  if (due || changed) {
    fx.autofilter_coef_tick = 0;
    fx.autofilter_coef_cutoff = cutoff;
    fx.autofilter_coef =
        biquadcoef(typename_, cutoff, q, 0.f, g_engine.sample_rate);
  }

  float filtered = biquadrun(fx.autofilter_st, fx.autofilter_coef, x);
  if (!std::isfinite(filtered)) {
    return 0.f;
  }
  return filtered;
}

float autowahinputboost(float sensitivitydb) {
  float gain = std::pow(10.f, sensitivitydb / 20.f);
  if (gain <= 0.f) {
    return 1.f;
  }
  return 1.f / gain;
}

float fxautowahbus(float x, int group) {
  if (!std::isfinite(x)) {
    return 0.f;
  }
  ZssFxGroup& fx = g_engine.fx[group];
  float basefreq = fxparam(group, kFxAutowahBase);
  if (basefreq <= 0.f) {
    basefreq = 100.f;
  }
  float octaves = fxparam(group, kFxAutowahOct);
  if (octaves <= 0.f) {
    octaves = kAutowahDefaultOct;
  }
  float sensitivity = fxparam(group, kFxAutowahSens);
  float gaindb = fxparam(group, kFxAutowahGain);
  float followersec = fxparam(group, kFxAutowahFollow);
  if (followersec <= 0.f) {
    followersec = 0.2f;
  }

  float alpha = 1.f - std::exp(-kTwoPi / (followersec * g_engine.sample_rate));
  float boost = autowahinputboost(sensitivity);
  float target = std::fabs(x * boost);
  fx.autowah_follower += (target - fx.autowah_follower) * alpha;

  float maxhz = basefreq * std::pow(2.f, octaves);
  if (maxhz > g_engine.sample_rate * 0.5f) {
    maxhz = g_engine.sample_rate * 0.5f;
  }
  float norm = fx.autowah_follower > 0.f
                   ? std::pow(fx.autowah_follower, kAutowahScaleExp)
                   : 0.f;
  float sweep = basefreq + (maxhz - basefreq) * norm;
  if (sweep < 20.f) {
    sweep = 20.f;
  }

  fx.autowah_coef_tick++;
  bool due = fx.autowah_coef_tick >= kFxCoefRecomputeTicks;
  bool changed =
      fx.autowah_sweep_cache <= 0.f ||
      std::fabs(sweep - fx.autowah_sweep_cache) / fx.autowah_sweep_cache >
          kFxCoefCutoffEps;
  if (due || changed) {
    fx.autowah_coef_tick = 0;
    fx.autowah_sweep_cache = sweep;
    fx.autowah_peak_coef =
        biquadcoef("peaking", sweep, kAutowahQ, gaindb, g_engine.sample_rate);
  }

  // Full-range swept peak so serial wet 1 keeps the voice body for echo.
  float filtered = biquadrun(fx.autowah_peak, fx.autowah_peak_coef, x);
  if (!std::isfinite(filtered)) {
    return 0.f;
  }
  return filtered;
}

float fxdistort(float x, int group) {
  float amt = fxparam(group, kFxDistortion);
  if (amt <= 0.f) {
    amt = 0.4f;
  }
  amt = clampf(amt, 0.f, 1.f);
  // Soft clip of the chain sample so serial wet 1 dirties the note
  // without replacing it with full-scale foldback.
  const float drive = 1.f + amt * kDistortDrive;
  return std::tanh(x * drive) / std::tanh(drive);
}

float fxphaser(float x, int group) {
  if (!std::isfinite(x)) {
    return 0.f;
  }
  ZssFxGroup& fx = g_engine.fx[group];
  float freq = fxparam(group, kFxPhaserFreq);
  if (freq <= 0.f) {
    freq = 0.3f;
  }
  float depth = clampf(fxparam(group, kFxPhaserDepth), 0.f, 1.f);
  float feedback = clampf(fxparam(group, kFxPhaserFeedback), 0.f, 0.75f);
  float base = fxparam(group, kFxPhaserBase);
  if (base <= 0.f) {
    base = 200.f;
  }
  int poles = static_cast<int>(fxparam(group, kFxPhaserPoles) + 0.5f);
  if (poles < 1) {
    poles = 4;
  }
  if (poles > 8) {
    poles = 8;
  }
  fx.phaser.SetLfoFreq(freq);
  fx.phaser.SetLfoDepth(depth);
  fx.phaser.SetFeedback(feedback);
  fx.phaser.SetFreq(base);
  fx.phaser.SetPoles(poles);
  // Daisy Phaser::Process sums stages; divide so wet stays near unity.
  return fx.phaser.Process(x) / static_cast<float>(poles);
}

float fxwet(int group, int send_idx) {
  return clampf(fxsendval(group, send_idx), 0.f, 1.f);
}

float fxinsert(float in, float wet, float processed) {
  if (wet <= 0.0001f) {
    return in;
  }
  return in * (1.f - wet) + processed * wet;
}

float fxechoinsert(float in, float wet, float delayed) {
  if (wet <= 0.0001f) {
    return in;
  }
  const float dry = 1.f - wet * (1.f - kEchoDryFloor);
  return in * dry + delayed * wet;
}

void initfxreturnchain(float sr) {
  g_engine.fx_return_attack_coef =
      1.f - std::exp(-1.f / (kFxReturnCompAttackSec * sr));
  g_engine.fx_return_release_coef =
      1.f - std::exp(-1.f / (kFxReturnCompReleaseSec * sr));
  for (int f = 0; f < kFxGroups; ++f) {
    g_engine.fx[f].return_comp_env = 0.f;
    g_engine.fx[f].fcrush_counter = 0;
    g_engine.fx[f].fcrush_held = 0.f;
    g_engine.fx[f].autofilter_phase = 0.f;
    biquadreset(g_engine.fx[f].autofilter_st);
    g_engine.fx[f].autowah_follower = 0.f;
    biquadreset(g_engine.fx[f].autowah_bp0);
    biquadreset(g_engine.fx[f].autowah_bp1);
    biquadreset(g_engine.fx[f].autowah_peak);
  }
}

float applyfxgroup(float sig, int group) {
  refreshfxderived(group);
  float x = sig;
  // Always tick processors, including delay/reverb, while wet is 0 so
  // re-enabling does not click; fxinsert still bypasses the output.
  float processed = fxautofilterbus(x, group);
  x = fxinsert(x, fxwet(group, kFxAutofilter), processed);
  processed = fxautowahbus(x, group);
  x = fxinsert(x, fxwet(group, kFxAutowah), processed);
  processed = fxfcrush(x, group);
  x = fxinsert(x, fxwet(group, kFxFc), processed);
  processed = fxdistort(x, group);
  x = fxinsert(x, fxwet(group, kFxDistort), processed);
  processed = fxphaser(x, group);
  x = fxinsert(x, fxwet(group, kFxPhaser), processed);
  processed = fxecho(x, group);
  x = fxechoinsert(x, fxwet(group, kFxEcho), processed);
  processed = fxreverb(x, group);
  x = fxinsert(x, fxwet(group, kFxReverb), processed);
  return x;
}
} // namespace zss_daisy
