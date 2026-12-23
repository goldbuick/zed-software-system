#include <doctest/doctest.h>

#include "store/queue.h"
#include "store/queuestate.h"

using mediapipe::MqQueue;
using mediapipe::MqQueueMeta;
using nlohmann::json;

namespace {

MqQueueMeta duration(double seconds) {
  MqQueueMeta meta;
  meta.durationsec = seconds;
  return meta;
}

std::vector<std::string> strings(const json& list) {
  return list.get<std::vector<std::string>>();
}

} // namespace

TEST_CASE("queue adds per player and plays fifo front") {
  MqQueue queue;
  queue.setlimit(3);
  CHECK(queue.add("p1", "goldbuick", "https://a.example").ok);
  CHECK(queue.add("p2", "guest", "https://b.example").ok);
  const json snap = queue.readsnapshot();
  CHECK(strings(snap.at("urls")) ==
        std::vector<std::string>{"https://a.example", "https://b.example"});
  CHECK(strings(snap.at("names")) ==
        std::vector<std::string>{"goldbuick", "guest"});
  CHECK(strings(snap.at("titles")) == std::vector<std::string>{"", ""});
  CHECK(snap.at("index") == 0);
  CHECK(snap.at("limit") == 3);
  CHECK(snap.at("pendingurls").empty());
  CHECK(snap.at("playedurls").empty());
  CHECK(snap.size() == 14);
  CHECK(queue.currenturl() == "https://a.example");
  queue.skip();
  CHECK(queue.currenturl() == "https://b.example");
  CHECK(strings(queue.readsnapshot().at("playedurls")) ==
        std::vector<std::string>{"https://a.example"});
}

TEST_CASE("queue rejects duplicate normalized urls") {
  MqQueue queue;
  CHECK(queue.add("p1", "goldbuick", "https://youtu.be/abc123").ok);
  const auto result =
      queue.add("p2", "guest", "https://www.youtube.com/watch?v=abc123");
  CHECK_FALSE(result.ok);
  CHECK(result.reason == "duplicate");
}

TEST_CASE("queue enforces per-player limit, counting pending") {
  MqQueue queue;
  queue.setlimit(3);
  CHECK(queue.add("p1", "g", "https://a.example").ok);
  CHECK(queue.add("p1", "g", "https://b.example").ok);
  CHECK(queue.add("p1", "g", "https://c.example").ok);
  CHECK(queue.add("p1", "g", "https://d.example").reason == "limit");
  CHECK(queue.countplayer("p1") == 3);

  MqQueue one;
  one.setlimit(1);
  CHECK(one.pend("p1", "g", "https://long.example").ok);
  CHECK_FALSE(one.add("p1", "g", "https://a.example").ok);
  CHECK(one.countplayer("p1") == 1);
}

TEST_CASE("queue clamps limit and parses disk past the index") {
  MqQueue queue;
  CHECK(queue.setlimit(999) == 200);
  CHECK(queue.setlimit(0) == 1);
  queue.applydisk(mediapipe::mqqueueparsedisk(
      json{{"urls", {"https://a.example", "https://b.example"}},
           {"names", {"a", "b"}},
           {"players", {"p1", "p2"}},
           {"index", 1},
           {"limit", 8}}));
  CHECK(queue.currenturl() == "https://b.example");
  CHECK(queue.readsnapshot().at("limit") == 8);
}

TEST_CASE("queue clear keeps played; pend/approve/reject") {
  MqQueue queue;
  queue.add("p1", "g", "https://a.example");
  CHECK(queue.shift()->url == "https://a.example");
  queue.pend("p1", "g", "https://long.example", duration(900));
  queue.clear();
  CHECK(queue.readsnapshot().at("urls").empty());
  CHECK(queue.readsnapshot().at("pendingurls").empty());
  CHECK(strings(queue.readsnapshot().at("playedurls")) ==
        std::vector<std::string>{"https://a.example"});

  CHECK(mediapipe::mqqueueneedspending(mediapipe::MQ_MAX_DURATION_SEC + 1));
  MqQueueMeta meta = duration(900);
  meta.title = "Long Mix";
  CHECK(queue.pend("p1", "g", "https://long.example", meta).ok);
  CHECK_FALSE(queue.add("p1", "g", "https://long.example").ok);
  CHECK(queue.approve(0)->url == "https://long.example");
  CHECK(queue.currenturl() == "https://long.example");
  CHECK(queue.allowlongforurl("https://long.example"));
  CHECK(queue.readsnapshot().at("pendingurls").empty());

  MqQueue rejects;
  rejects.pend("p1", "g", "https://long.example");
  CHECK(rejects.reject(0)->url == "https://long.example");
  CHECK_FALSE(rejects.currenturl().has_value());
  CHECK_FALSE(rejects.reject(0).has_value());
}

TEST_CASE("queue short-form duplicates") {
  CHECK(mediapipe::mqqueueshortformallowsduplicate(30));
  CHECK_FALSE(mediapipe::mqqueueshortformallowsduplicate(30.1));
  CHECK_FALSE(mediapipe::mqqueueshortformallowsduplicate(0));

  MqQueue queue;
  CHECK(queue.add("p1", "g", "https://short.example/a", duration(10)).ok);
  CHECK(queue.add("p1", "g", "https://short.example/a", duration(10)).ok);
  CHECK(queue.readsnapshot().at("urls").size() == 2);

  MqQueue reuse;
  CHECK(reuse.add("p1", "g", "https://short.example/reuse", duration(12)).ok);
  CHECK(reuse.add("p1", "g", "https://short.example/reuse", duration(0)).ok);
  CHECK(reuse.readdisk().at("durations") == json{12, 12});

  MqQueue shape;
  MqQueueMeta video = duration(15);
  video.audioonly = false;
  MqQueueMeta audio = duration(15);
  audio.audioonly = true;
  CHECK(shape.add("p1", "g", "https://short.example/video", video).ok);
  CHECK(shape.add("p1", "g", "https://short.example/video", audio).ok);
  CHECK(shape.readdisk().at("audioonlys") == json{false, false});

  MqQueue longer;
  CHECK(longer.add("p1", "g", "https://long.example/c", duration(60)).ok);
  CHECK(longer.add("p1", "g", "https://long.example/c", duration(60)).reason ==
        "duplicate");
}

TEST_CASE("mqqueueprepleadurls lead count") {
  using mediapipe::mqqueueprepleadurls;
  using V = std::vector<std::string>;
  // Next URL only when the queue is short.
  CHECK(mqqueueprepleadurls(
            {{"https://a.example/0", 20}, {"https://a.example/1", 90}}, 0) ==
        V{"https://a.example/1"});
  // Default lead is 4 after the playing front (index 0).
  CHECK(mqqueueprepleadurls({{"https://a.example/0", 20},
                             {"https://a.example/1", 20},
                             {"https://a.example/2", 20},
                             {"https://a.example/3", 20},
                             {"https://a.example/4", 20},
                             {"https://a.example/5", 20}},
                            0) ==
        V{"https://a.example/1", "https://a.example/2", "https://a.example/3",
          "https://a.example/4"});
  // Unknown duration no longer truncates the lead.
  CHECK(mqqueueprepleadurls({{"https://a.example/0", 20},
                             {"https://a.example/1", 0},
                             {"https://a.example/2", 20}},
                            0) ==
        V{"https://a.example/1", "https://a.example/2"});
  CHECK(mqqueueprepleadurls({{"https://a.example/0", 20}}, 0).empty());
  CHECK(mqqueueprepleadurls({{"https://a.example/0", 20},
                             {"https://a.example/1", 20},
                             {"https://a.example/2", 20}},
                            0, 1) == V{"https://a.example/1"});
}

TEST_CASE("queue readdisk round-trips through parsedisk") {
  MqQueue queue;
  MqQueueMeta meta = duration(42);
  meta.title = "Song";
  meta.submittedat = 1700000000000;
  meta.audioonly = true;
  queue.add("p1", "g", "https://a.example", meta);
  queue.pend("p2", "h", "https://b.example", duration(1200));
  queue.add("p1", "g", "https://c.example", duration(5));
  queue.shift();
  const json disk = queue.readdisk();
  CHECK(mediapipe::mqqueueparsedisk(disk) == disk);
  MqQueue copy;
  copy.applydisk(mediapipe::mqqueueparsedisk(disk));
  CHECK(copy.readdisk() == disk);
}
