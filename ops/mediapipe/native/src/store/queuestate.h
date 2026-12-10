#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace mediapipe {

// Port of shared/queue.ts queue ownership (the renderer helperqueue).
const double MQ_MAX_DURATION_SEC = 10 * 60;
const double MQ_SHORT_FORM_ALLOW_DUP_SEC = 30;
// Next N queue URLs after the playing front (matches prep concurrency).
const int MQ_PREP_LEAD_COUNT = 4;

struct MqQueueEntry {
  std::string url;
  std::string player;
  std::string name;
  std::string key;
  std::string title;
  double durationsec = 0;
  double submittedat = 0;
  bool allowlong = false;
  bool audioonly = false;
};

// MQ_QUEUE_META: every field may be undefined.
struct MqQueueMeta {
  std::optional<std::string> title;
  std::optional<double> durationsec;
  std::optional<double> submittedat;
  std::optional<bool> allowlong;
  std::optional<bool> audioonly;
};

// MQ_QUEUE_ADD_RESULT: empty reason means ok.
struct MqQueueAddResult {
  bool ok = true;
  std::string reason;
};

struct MqPrepLeadEntry {
  std::string url;
  double durationsec = 0;
};

bool mqqueueshortformallowsduplicate(double durationsec);
bool mqqueueneedspending(double durationsec);
std::vector<std::string>
mqqueueprepleadurls(const std::vector<MqPrepLeadEntry>& entries,
                    double currentindex, int leadcount = MQ_PREP_LEAD_COUNT);

class MqQueue {
public:
  // Takes a disk object already passed through mqqueueparsedisk.
  void applydisk(const nlohmann::json& disk);
  nlohmann::json readdisk() const;
  nlohmann::json readsnapshot() const;

  std::optional<std::string> currenturl() const;
  std::vector<std::string> urls() const;
  bool allowlongforurl(const std::string& url) const;
  bool audioonlyforurl(const std::string& url) const;
  double durationforkey(const std::string& key) const;
  double durationforurl(const std::string& url) const;
  // helperqueueprepleadurls: next leadcount URLs after the playing front.
  std::vector<std::string> prepleadurls() const;

  MqQueueAddResult add(const std::string& player, const std::string& name,
                       const std::string& url, MqQueueMeta meta = {});
  MqQueueAddResult pend(const std::string& player, const std::string& name,
                        const std::string& url, MqQueueMeta meta = {});
  std::optional<MqQueueEntry> approve(double index);
  std::optional<MqQueueEntry> reject(double index);
  std::optional<MqQueueEntry> shift();
  std::optional<std::string> skip();
  void clear();
  double setlimit(double limit);
  double countplayer(const std::string& player) const;
  double limit() const { return limit_; }

private:
  bool haskey(const std::string& key) const;
  const MqQueueEntry* entryforkey(const std::string& key) const;
  // Returns the reason, or empty when the entry may be stored.
  std::string admit(const std::string& player, const std::string& key,
                    MqQueueMeta& meta) const;

  std::vector<MqQueueEntry> entries_;
  std::vector<MqQueueEntry> pending_;
  std::vector<MqQueueEntry> played_;
  double limit_ = 5;
};

} // namespace mediapipe
