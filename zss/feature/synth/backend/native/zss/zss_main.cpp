/**
 * ZSS DaisySP synth — see zss/README.md for module map.
 */
#ifdef __arm__
#undef __arm__
#endif

#include "zss_internal.h"

namespace zss_daisy {

// --- Dynamics: play-bus sidechain, main compressor, razzle, string machine ---

void resetsidechainstate() {
  g_engine.sc_prevgaindb = 0.f;
  g_engine.sc_prevlevel = 1e-6f;
  g_engine.sc_gainlinear = std::pow(10.f, kScMakeupDb / 20.f);
  g_engine.sc_drum_fast = 0.f;
  g_engine.sc_drum_slow = 0.f;
}

void initmainchain(float sr) {
  g_engine.comp_env = 0.f;
  g_engine.comp_gain_smooth = 1.f;
  g_engine.comp_attack_coef = 1.f - std::exp(-1.f / (kMainCompAttackSec * sr));
  g_engine.comp_release_coef =
      1.f - std::exp(-1.f / (kMainCompReleaseSec * sr));
  g_engine.comp_gain_attack_coef =
      1.f - std::exp(-1.f / (kMainCompGainAttackSec * sr));
  g_engine.comp_gain_release_coef =
      1.f - std::exp(-1.f / (kMainCompGainReleaseSec * sr));
  resetsidechainstate();
}

void initrazzlechain(float sr) {
  g_engine.razzlevibratolfo.Init(sr);
  g_engine.razzlevibratolfo.SetFreq(0.125f);
  g_engine.razzlevibratolfo.SetWaveform(Oscillator::WAVE_SQUARE);
  g_engine.razzlevibratolfo.SetAmp(1.f);
  g_engine.razzlechoruslfo.Init(sr);
  g_engine.razzlechoruslfo.SetFreq(0.01f);
  g_engine.razzlechoruslfo.SetWaveform(Oscillator::WAVE_SAW);
  g_engine.razzlechoruslfo.SetAmp(1.f);
  g_engine.razzlehissmod.Init(sr);
  g_engine.razzlehissmod.SetFreq(0.25f * kPi);
  g_engine.razzlehissmod.SetWaveform(Oscillator::WAVE_SIN);
  g_engine.razzlehissmod.SetAmp(1.f);
  g_engine.razzlehiss.Init();
  g_engine.razzle_vib_pos = 0;
  g_engine.razzle_chorus_pos = 0;
  std::memset(g_engine.razzle_vib_buf, 0, sizeof(g_engine.razzle_vib_buf));
  std::memset(g_engine.razzle_chorus_buf, 0,
              sizeof(g_engine.razzle_chorus_buf));
}

float sidechaindrumonset(float drumtap) {
  const float absx = std::fabs(drumtap);
  const float sr = g_engine.sample_rate;
  const float fast_attack = 1.f - std::exp(-1.f / (kScAttackSec * sr));
  const float fast_release =
      1.f - std::exp(-1.f / (kScDrumOnsetFastReleaseSec * sr));
  const float slow_attack =
      1.f - std::exp(-1.f / (kScDrumOnsetSlowAttackSec * sr));
  const float slow_release =
      1.f - std::exp(-1.f / (kScDrumOnsetSlowReleaseSec * sr));
  const float fast_coef =
      absx > g_engine.sc_drum_fast ? fast_attack : fast_release;
  g_engine.sc_drum_fast += (absx - g_engine.sc_drum_fast) * fast_coef;
  const float slow_coef =
      absx > g_engine.sc_drum_slow ? slow_attack : slow_release;
  g_engine.sc_drum_slow += (absx - g_engine.sc_drum_slow) * slow_coef;
  const float onset = g_engine.sc_drum_fast - g_engine.sc_drum_slow;
  if (onset <= 0.f) {
    return 0.f;
  }
  return onset * kScDrumOnsetGain;
}

float sidechainkey(float bg, float tts, float drumtap) {
  const float sc_send_trim = dbtoamp(-12.f);
  const float sc_drum_trim = dbtoamp(kScDrumKeyDb);
  float trigger = 0.f;
  trigger += std::fabs(bg) * sc_send_trim;
  trigger += std::fabs(tts) * sc_send_trim;
  trigger += std::fabs(drumtap) * sc_drum_trim;
  if (trigger < kScTriggerFloor) {
    trigger = 0.f;
  }
  return trigger;
}

void sidechainupdate(float signal) {
  float s = std::fabs(signal);
  const float sc_attack =
      1.f - std::exp(-1.f / (kScAttackSec * g_engine.sample_rate));
  const float sc_det_release =
      1.f - std::exp(-1.f / (kScDetectorReleaseSec * g_engine.sample_rate));
  const float sc_release =
      1.f - std::exp(-1.f / (kScReleaseSec * g_engine.sample_rate));
  // Peak-aware power follower: fast attack on hits, short hold so clap peaks
  // register; gain recovery still uses kScReleaseSec.
  const float power = s * s;
  const float det_coef =
      power > g_engine.sc_prevlevel ? sc_attack : sc_det_release;
  g_engine.sc_prevlevel += (power - g_engine.sc_prevlevel) * det_coef;
  if (g_engine.sc_prevlevel < 1e-6f) {
    g_engine.sc_prevlevel = 1e-6f;
  }
  float leveldb = std::log10(g_engine.sc_prevlevel) * 10.f;
  float above = leveldb - (-42.f);
  float targetdb = above / 5.f - above;
  if (targetdb > 0.f) {
    targetdb = 0.f;
  }
  float gaindb = targetdb;
  if (gaindb < g_engine.sc_prevgaindb) {
    gaindb =
        g_engine.sc_prevgaindb + (gaindb - g_engine.sc_prevgaindb) * sc_attack;
  } else {
    gaindb =
        g_engine.sc_prevgaindb + (gaindb - g_engine.sc_prevgaindb) * sc_release;
  }
  g_engine.sc_prevgaindb = gaindb;
  g_engine.sc_gainlinear = std::pow(10.f, (gaindb + kScMakeupDb) / 20.f);
}

float sidechaingain() { return 1.f + (g_engine.sc_gainlinear - 1.f) * kScMix; }

namespace {

float readlinearvol(float vol) {
  if (vol <= kVolMuteFloor) {
    return 0.f;
  }
  return vol / 100.f;
}

float readsabbvol(int slot) {
  return readlinearvol(readctrl(off_main() + slot));
}

} // namespace

float readttsvolume() { return readsabbvol(2); }

float razzledelay(float* buf, int& pos, int len, float in, float delaysec) {
  int d = std::max(1, static_cast<int>(delaysec * g_engine.sample_rate));
  if (d >= len) {
    d = len - 1;
  }
  int readpos = pos - d;
  if (readpos < 0) {
    readpos += len;
  }
  float out = buf[readpos];
  buf[pos] = in;
  pos = (pos + 1) % len;
  return out;
}

float compressorskneedb(float dbover, float ratio, float kneedb) {
  // Soft knee spans threshold +/- halfknee. GR is always >= 0 and meets the
  // hard knee at +halfknee: GR = dbover * (1 - 1/ratio).
  if (kneedb <= 0.f) {
    if (dbover <= 0.f) {
      return 0.f;
    }
    return dbover - dbover / ratio;
  }
  const float halfknee = kneedb * 0.5f;
  if (dbover <= -halfknee) {
    return 0.f;
  }
  const float slope = 1.f - 1.f / ratio;
  if (dbover < halfknee) {
    const float x = dbover + halfknee;
    return x * x / (2.f * kneedb) * slope;
  }
  return dbover * slope;
}

float maincomptargetgain() {
  if (g_engine.comp_env <= 0.f) {
    return 1.f;
  }
  const float thresh = std::pow(10.f, kMainCompThresholdDb / 20.f);
  const float dbover = 20.f * std::log10(g_engine.comp_env / thresh);
  const float reduced =
      compressorskneedb(dbover, kMainCompRatio, kMainCompKneeDb);
  return std::pow(10.f, -reduced / 20.f);
}

void maincompdetect(float ax) {
  // RMS detector (Tone Compressor style) instead of peak follower.
  const float power = ax * ax;
  if (power < kMainCompSilenceFloor * kMainCompSilenceFloor) {
    g_engine.comp_env *= kMainCompSilenceDecay;
    if (g_engine.comp_env < 1e-8f) {
      g_engine.comp_env = 0.f;
    }
    return;
  }
  float coef = (power > g_engine.comp_env * g_engine.comp_env)
                   ? g_engine.comp_attack_coef
                   : g_engine.comp_release_coef;
  // Smooth in linear amplitude space via sqrt of smoothed power.
  float env_power = g_engine.comp_env * g_engine.comp_env;
  env_power += (power - env_power) * coef;
  g_engine.comp_env = std::sqrt(std::max(env_power, 0.f));
}

float maincompressor(float x) {
  if (readctrl(off_main() + kMainCompBypassIdx) > 0.5f) {
    g_engine.comp_gr_db = 0.f;
    return x;
  }
  maincompdetect(std::fabs(x));
  float target = maincomptargetgain();
  float gcoef = (target < g_engine.comp_gain_smooth)
                    ? g_engine.comp_gain_attack_coef
                    : g_engine.comp_gain_release_coef;
  g_engine.comp_gain_smooth += (target - g_engine.comp_gain_smooth) * gcoef;
  const float applied =
      (1.f - kMainCompMix) + kMainCompMix * g_engine.comp_gain_smooth;
  const float grlinear = std::max(applied, 1e-6f);
  g_engine.comp_gr_db = 20.f * std::log10(grlinear);
  return x * applied;
}

float applyrazzlemodulation(float input) {
  float vibratodepth = g_engine.razzlevibratolfo.Process() * 0.0015f;
  float vibtap = razzledelay(g_engine.razzle_vib_buf, g_engine.razzle_vib_pos,
                             512, input, 0.005f + vibratodepth);
  float vibrato = input + (vibtap - input) * kRazzleVibratoWet;

  float chorusdepth =
      g_engine.razzlechoruslfo.Process() * kRazzleChorusDepthSec;
  // Part A only: no hiss into chorus (hiss is Part B, post-master).
  float chortap =
      razzledelay(g_engine.razzle_chorus_buf, g_engine.razzle_chorus_pos, 512,
                  vibrato, kRazzleChorusBaseSec + chorusdepth);
  return vibrato + (chortap - vibrato) * kRazzleChorusWet;
}

float applyrazzlehiss() {
  float hissmod =
      0.35f + 0.65f * (0.5f + 0.5f * g_engine.razzlehissmod.Process());
  return g_engine.razzlehiss.Process() * kRazzleHissGain * hissmod;
}

float readplayvolume() { return readsabbvol(0); }

float readbgplayvolume() { return readsabbvol(1); }

float readdrumvolume() { return readplayvolume(); }

float readmastervolume() { return readsabbvol(kMainVolIdx); }

void applypluckparams(ZssVoice& v, int cfg) {
  const float structure = readctrl(cfg + 6);
  const float brightness = readctrl(cfg + 7);
  const float damping =
      std::min(clampf(readctrl(cfg + 8), 0.f, 1.f), kKarplusMaxDamping);
  const float accent = readctrl(cfg + 9);
  if (structure != v.pluckprev[0]) {
    v.stringvoice.SetStructure(structure);
    v.pluckprev[0] = structure;
  }
  if (brightness != v.pluckprev[1]) {
    v.stringvoice.SetBrightness(brightness);
    v.pluckprev[1] = brightness;
  }
  if (damping != v.pluckprev[2]) {
    v.stringvoice.SetDamping(damping);
    v.pluckprev[2] = damping;
  }
  if (accent != v.pluckprev[3]) {
    v.stringvoice.SetAccent(accent);
    v.pluckprev[3] = accent;
  }
}

void applystringensembleparams(ZssVoice& v, int cfg, float& detunecents,
                               float& pwmdepth, float& vibcents,
                               float& filterscale) {
  const float detraw = readctrl(cfg + 6);
  const float pwmraw = readctrl(cfg + 7);
  const float vibraw = readctrl(cfg + 8);
  const float filtraw = readctrl(cfg + 9);
  // SAB owns defaults (JS writes on type select); 0 is a valid ear extreme.
  detunecents = clampf(detraw, 0.f, 1.f) * kStringMaxDetuneCents;
  pwmdepth = clampf(pwmraw, 0.f, 1.f);
  vibcents = clampf(vibraw, 0.f, 1.f) * kStringMaxVibCents;
  filterscale = clampf(filtraw, 0.f, 1.f);
}

void applystringvoicepreset(ZssVoice& v, int algo) {
  if (v.stringvoicepreset == algo) {
    return;
  }
  v.stringvoicepreset = algo;
  if (algo == 1) {
    v.pluckprev[0] = v.pluckprev[1] = v.pluckprev[2] = v.pluckprev[3] = -1.f;
  }
}

float stringmachinevoice(ZssVoice& v, float hz, float envout, float detunecents,
                         float pwmdepth, float vibcents, float filterscale) {
  v.stringviblfo.SetFreq(4.8f);
  v.stringviblfo.SetWaveform(Oscillator::WAVE_TRI);
  v.stringviblfo.SetAmp(1.f);
  const float viblfo = v.stringviblfo.Process() * (vibcents / 1200.f);

  const float pwmmod = std::pow(clampf(pwmdepth, 0.f, 1.f), 0.72f);
  v.stringpwmlfo.SetFreq(0.75f);
  v.stringpwmlfo.SetWaveform(Oscillator::WAVE_SQUARE);
  v.stringpwmlfo.SetAmp(1.f);
  const float pwmfm = v.stringpwmlfo.Process() * pwmmod * 0.0045f;

  v.sparklemod.SetFreq(0.12f + detunecents * 0.015f);
  v.sparklemod.SetWaveform(Oscillator::WAVE_SIN);
  v.sparklemod.SetAmp(1.f);
  const float ensemble = v.sparklemod.Process() * 0.0018f;

  const float detmul = std::pow(2.f, detunecents / 1200.f);
  const float hz1 = hz * (1.f + viblfo);
  const float hz2 = hz * detmul * (1.f + pwmfm + ensemble);

  const float vco1 = oscbasicwave(v.synthosc, 3, hz1, 1.f);
  const float vco2 = oscbasicwave(v.synthmod, 3, hz2, 1.f);
  float sig = (vco1 + vco2) * 0.5f;
  sig +=
      oscbasicwave(v.algoops[0], 3, hz * 0.5f * (1.f - ensemble * 0.3f), 1.f) *
      kStringSubOctaveMix;
  sig /= (1.f + kStringSubOctaveMix);

  const float kf = std::pow(clampf(hz / 440.f, 0.25f, 4.f), 0.38f);
  const float basecut = 520.f + kf * 2100.f;
  const float atkboost = clampf(envout * 2.5f, 0.f, 1.f);
  const float filtenv = envout * (650.f + atkboost * 450.f) * filterscale;
  const float cutoff =
      clampf((basecut + filtenv) * (0.75f + filterscale * 0.5f), 400.f,
             g_engine.sample_rate * 0.33f);
  v.stringlp.SetFreq(cutoff);
  v.stringlp.SetRes(0.12f + filterscale * 0.08f);
  v.stringlp.SetDrive(1.f);
  v.stringlp.Process(sig);
  float out = v.stringlp.Low();

  v.stringbodylo.SetFreq(450.f);
  v.stringbodylo.SetRes(0.35f);
  v.stringbodylo.Process(sig);
  out += v.stringbodylo.Band() * kStringBodyLowMix;

  v.stringbodyhi.SetFreq(3000.f);
  v.stringbodyhi.SetRes(0.2f);
  v.stringbodyhi.Process(sig);
  out += v.stringbodyhi.Band() * kStringBodyHiMix;

  const float nois = stringbownoisesample(v);
  v.stringbowhp.SetFilterMode(OnePole::FILTER_MODE_HIGH_PASS);
  float hpnorm = 1200.f / g_engine.sample_rate;
  if (hpnorm > 0.497f) {
    hpnorm = 0.497f;
  }
  v.stringbowhp.SetFrequency(hpnorm);
  out += v.stringbowhp.Process(nois) * envout * kStringBowNoiseMix;

  return out;
}
} // namespace zss_daisy
