#include "store/queuestate.h"

#include <algorithm>
#include <chrono>
#include <cmath>

#include "store/urlnormalize.h"

namespace mediapipe {

namespace {

const double MQ_MIN_PER_PLAYER_LIMIT = 1;
const double MQ_MAX_PER_PLAYER_LIMIT = 50;
const size_t MQ_PLAYED_CAP = 100;

double nowms() {
  return static_cast<double>(
      std::chrono::duration_cast<std::chrono::milliseconds>(
          std::chrono::system_clock::now().time_since_epoch())
          .count());
}

nlohmann::json number(double value) {
  if (value == std::trunc(value) && std::fabs(value) < 9e15) {
    return static_cast<int64_t>(value);
  }
  return value;
}

double clamplimit(double limit) {
  return std::max(MQ_MIN_PER_PLAYER_LIMIT,
                  std::min(MQ_MAX_PER_PLAYER_LIMIT, std::floor(limit)));
}

bool positive(double value) { return std::isfinite(value) && value > 0; }

MqQueueEntry makeentry(const std::string& url, const std::string& player,
                       const std::string& name, const MqQueueMeta& meta) {
  MqQueueEntry entry;
  entry.url = url;
  entry.player = player;
  entry.name = name;
  entry.key = mqqueuenormalizeurl(url);
  entry.title = meta.title.value_or("");
  const double durationsec = meta.durationsec.value_or(NAN);
  entry.durationsec = std::isfinite(durationsec) ? durationsec : 0;
  const double submittedat = meta.submittedat.value_or(NAN);
  entry.submittedat = positive(submittedat) ? std::floor(submittedat) : nowms();
  entry.allowlong = meta.allowlong.value_or(false);
  entry.audioonly = meta.audioonly.value_or(false);
  return entry;
}

std::vector<MqQueueEntry>
entriesfromdisk(const nlohmann::json& disk, const char* urlskey,
                const char* nameskey, const char* playerskey,
                const char* titleskey, const char* durationskey,
                const char* submittedkey, const char* allowkey,
                const char* audiokey, size_t startindex) {
  std::vector<MqQueueEntry> out;
  const nlohmann::json& urls = disk.at(urlskey);
  const auto at = [&disk](const char* key, size_t i) -> nlohmann::json {
    if (!key) {
      return nullptr;
    }
    const nlohmann::json& list = disk.at(key);
    return i < list.size() ? list[i] : nlohmann::json(nullptr);
  };
  for (size_t i = startindex; i < urls.size(); ++i) {
    const std::string url = urls[i].get<std::string>();
    if (url.empty()) {
      continue;
    }
    MqQueueMeta meta;
    const nlohmann::json title = at(titleskey, i);
    meta.title = title.is_string() ? title.get<std::string>() : "";
    const nlohmann::json duration = at(durationskey, i);
    meta.durationsec = duration.is_number() ? duration.get<double>() : 0;
    const nlohmann::json submitted = at(submittedkey, i);
    if (submitted.is_number()) {
      meta.submittedat = submitted.get<double>();
    }
    const nlohmann::json allow = at(allowkey, i);
    meta.allowlong = allow.is_boolean() && allow.get<bool>();
    const nlohmann::json audio = at(audiokey, i);
    meta.audioonly = audio.is_boolean() && audio.get<bool>();
    const nlohmann::json player = at(playerskey, i);
    const nlohmann::json name = at(nameskey, i);
    out.push_back(
        makeentry(url, player.is_string() ? player.get<std::string>() : "",
                  name.is_string() ? name.get<std::string>() : "", meta));
  }
  return out;
}

} // namespace

bool mqqueueshortformallowsduplicate(double durationsec) {
  return positive(durationsec) && durationsec <= MQ_SHORT_FORM_ALLOW_DUP_SEC;
}

bool mqqueueneedspending(double durationsec) {
  return !positive(durationsec) || durationsec > MQ_MAX_DURATION_SEC;
}

std::vector<std::string>
mqqueueprepleadurls(const std::vector<MqPrepLeadEntry>& entries,
                    double currentindex, double leadsec) {
  std::vector<std::string> out;
  double sum = 0;
  const double startraw = std::max(0.0, std::floor(currentindex) + 1);
  const double cap = positive(leadsec) ? leadsec : MQ_PREP_LEAD_SEC;
  for (size_t i = static_cast<size_t>(startraw); i < entries.size(); ++i) {
    const std::string url = jstrim(entries[i].url);
    if (url.empty()) {
      continue;
    }
    const double known =
        positive(entries[i].durationsec) ? entries[i].durationsec : 0;
    if (out.empty()) {
      out.push_back(url);
      if (known <= 0) {
        break;
      }
      sum += known;
      if (sum >= cap) {
        break;
      }
      continue;
    }
    if (known <= 0 || sum + known > cap) {
      break;
    }
    out.push_back(url);
    sum += known;
  }
  return out;
}

void MqQueue::applydisk(const nlohmann::json& disk) {
  const size_t index = disk.at("index").get<size_t>();
  entries_ =
      entriesfromdisk(disk, "urls", "names", "players", "titles", "durations",
                      "submittedats", "allowlongs", "audioonlys", index);
  pending_ = entriesfromdisk(
      disk, "pendingurls", "pendingnames", "pendingplayers", "pendingtitles",
      "pendingdurations", "pendingsubmittedats", nullptr, nullptr, 0);
  played_ = entriesfromdisk(disk, "playedurls", "playednames", nullptr,
                            "playedtitles", nullptr, "playedsubmittedats",
                            nullptr, nullptr, 0);
  limit_ = clamplimit(disk.at("limit").get<double>());
}

nlohmann::json MqQueue::readdisk() const {
  nlohmann::json disk = nlohmann::json::object();
  const auto column = [](const std::vector<MqQueueEntry>& list,
                         auto field) -> nlohmann::json {
    nlohmann::json out = nlohmann::json::array();
    for (const MqQueueEntry& entry : list) {
      out.push_back(field(entry));
    }
    return out;
  };
  const auto url = [](const MqQueueEntry& e) { return nlohmann::json(e.url); };
  const auto name = [](const MqQueueEntry& e) {
    return nlohmann::json(e.name);
  };
  const auto player = [](const MqQueueEntry& e) {
    return nlohmann::json(e.player);
  };
  const auto title = [](const MqQueueEntry& e) {
    return nlohmann::json(e.title);
  };
  const auto duration = [](const MqQueueEntry& e) {
    return number(e.durationsec);
  };
  const auto submitted = [](const MqQueueEntry& e) {
    return number(e.submittedat);
  };
  disk["urls"] = column(entries_, url);
  disk["names"] = column(entries_, name);
  disk["players"] = column(entries_, player);
  disk["titles"] = column(entries_, title);
  disk["durations"] = column(entries_, duration);
  disk["submittedats"] = column(entries_, submitted);
  disk["allowlongs"] = column(entries_, [](const MqQueueEntry& e) {
    return nlohmann::json(e.allowlong);
  });
  disk["audioonlys"] = column(entries_, [](const MqQueueEntry& e) {
    return nlohmann::json(e.audioonly);
  });
  disk["index"] = 0;
  disk["limit"] = number(limit_);
  disk["pendingurls"] = column(pending_, url);
  disk["pendingnames"] = column(pending_, name);
  disk["pendingplayers"] = column(pending_, player);
  disk["pendingtitles"] = column(pending_, title);
  disk["pendingdurations"] = column(pending_, duration);
  disk["pendingsubmittedats"] = column(pending_, submitted);
  disk["playedurls"] = column(played_, url);
  disk["playednames"] = column(played_, name);
  disk["playedtitles"] = column(played_, title);
  disk["playedsubmittedats"] = column(played_, submitted);
  return disk;
}

nlohmann::json MqQueue::readsnapshot() const {
  const nlohmann::json disk = readdisk();
  nlohmann::json snap = nlohmann::json::object();
  for (const char* key :
       {"urls", "names", "titles", "submittedats", "index", "limit",
        "pendingurls", "pendingnames", "pendingtitles", "pendingdurations",
        "playedurls", "playednames", "playedtitles", "playedsubmittedats"}) {
    snap[key] = disk.at(key);
  }
  return snap;
}

std::optional<std::string> MqQueue::currenturl() const {
  if (entries_.empty()) {
    return std::nullopt;
  }
  return entries_.front().url;
}

std::vector<std::string> MqQueue::urls() const {
  std::vector<std::string> out;
  for (const MqQueueEntry& entry : entries_) {
    out.push_back(entry.url);
  }
  return out;
}

bool MqQueue::allowlongforurl(const std::string& url) const {
  const std::string key = mqqueuenormalizeurl(url);
  for (const MqQueueEntry& entry : entries_) {
    if (entry.key == key) {
      return entry.allowlong;
    }
  }
  return false;
}

bool MqQueue::audioonlyforurl(const std::string& url) const {
  const std::string key = mqqueuenormalizeurl(url);
  for (const MqQueueEntry& entry : entries_) {
    if (entry.key == key) {
      return entry.audioonly;
    }
  }
  return false;
}

double MqQueue::durationforkey(const std::string& key) const {
  for (const auto* list : {&entries_, &pending_}) {
    for (const MqQueueEntry& entry : *list) {
      if (entry.key == key && positive(entry.durationsec)) {
        return entry.durationsec;
      }
    }
  }
  return 0;
}

double MqQueue::durationforurl(const std::string& url) const {
  return durationforkey(mqqueuenormalizeurl(jstrim(url)));
}

std::vector<std::string> MqQueue::prepleadurls() const {
  std::vector<MqPrepLeadEntry> lead;
  for (const MqQueueEntry& entry : entries_) {
    lead.push_back({entry.url, entry.durationsec});
  }
  return mqqueueprepleadurls(lead, 0);
}

bool MqQueue::haskey(const std::string& key) const {
  return entryforkey(key) != nullptr;
}

const MqQueueEntry* MqQueue::entryforkey(const std::string& key) const {
  for (const auto* list : {&entries_, &pending_}) {
    for (const MqQueueEntry& entry : *list) {
      if (entry.key == key) {
        return &entry;
      }
    }
  }
  return nullptr;
}

std::string MqQueue::admit(const std::string& player, const std::string& key,
                           MqQueueMeta& meta) const {
  if (haskey(key)) {
    const double probed = meta.durationsec.value_or(NAN);
    const double durationsec =
        mqqueueshortformallowsduplicate(probed) ? probed : durationforkey(key);
    if (!mqqueueshortformallowsduplicate(durationsec)) {
      return "duplicate";
    }
    const MqQueueEntry* existing = entryforkey(key);
    meta.audioonly = existing->audioonly;
    meta.allowlong = existing->allowlong || meta.allowlong.value_or(false);
    if (!positive(probed)) {
      meta.durationsec = durationsec;
    }
  }
  if (countplayer(player) >= limit_) {
    return "limit";
  }
  return "";
}

MqQueueAddResult MqQueue::add(const std::string& player,
                              const std::string& name, const std::string& url,
                              MqQueueMeta meta) {
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return {false, "empty"};
  }
  const std::string reason = admit(player, mqqueuenormalizeurl(trimmed), meta);
  if (!reason.empty()) {
    return {false, reason};
  }
  entries_.push_back(makeentry(trimmed, player, name, meta));
  return {};
}

MqQueueAddResult MqQueue::pend(const std::string& player,
                               const std::string& name, const std::string& url,
                               MqQueueMeta meta) {
  const std::string trimmed = jstrim(url);
  if (trimmed.empty()) {
    return {false, "empty"};
  }
  const std::string reason = admit(player, mqqueuenormalizeurl(trimmed), meta);
  if (!reason.empty()) {
    return {false, reason};
  }
  pending_.push_back(makeentry(trimmed, player, name, meta));
  return {};
}

std::optional<MqQueueEntry> MqQueue::approve(double index) {
  const double i = std::floor(index);
  if (!std::isfinite(i) || i < 0 || i >= double(pending_.size())) {
    return std::nullopt;
  }
  MqQueueEntry entry = pending_[size_t(i)];
  entry.allowlong = true;
  pending_.erase(pending_.begin() + std::ptrdiff_t(i));
  entries_.push_back(entry);
  return entry;
}

std::optional<MqQueueEntry> MqQueue::reject(double index) {
  const double i = std::floor(index);
  if (!std::isfinite(i) || i < 0 || i >= double(pending_.size())) {
    return std::nullopt;
  }
  MqQueueEntry entry = pending_[size_t(i)];
  pending_.erase(pending_.begin() + std::ptrdiff_t(i));
  return entry;
}

std::optional<MqQueueEntry> MqQueue::shift() {
  if (entries_.empty()) {
    return std::nullopt;
  }
  MqQueueEntry removed = entries_.front();
  entries_.erase(entries_.begin());
  played_.push_back(removed);
  if (played_.size() > MQ_PLAYED_CAP) {
    played_.erase(played_.begin(),
                  played_.end() - std::ptrdiff_t(MQ_PLAYED_CAP));
  }
  return removed;
}

std::optional<std::string> MqQueue::skip() {
  shift();
  return currenturl();
}

void MqQueue::clear() {
  entries_.clear();
  pending_.clear();
}

double MqQueue::setlimit(double limit) {
  limit_ = clamplimit(limit);
  return limit_;
}

double MqQueue::countplayer(const std::string& player) const {
  double count = 0;
  for (const auto* list : {&entries_, &pending_}) {
    for (const MqQueueEntry& entry : *list) {
      if (entry.player == player) {
        count += 1;
      }
    }
  }
  return count;
}

} // namespace mediapipe
