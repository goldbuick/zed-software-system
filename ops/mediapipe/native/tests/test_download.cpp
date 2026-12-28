#include <doctest/doctest.h>

#ifndef _WIN32

#include <chrono>
#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <thread>
#include <vector>

#include "fetch/downloadmanager.h"
#include "fetch/mediafiles.h"
#include "fetch/subprocess.h"

using nlohmann::json;
namespace fs = std::filesystem;

namespace {

const char* const FAKE_YTDLP = R"(#!/bin/sh
printf '%s\n' "$*" >> "$PWD/invocations.log"
cookiefile=
prev=
for arg in "$@"; do
  if [ "$prev" = "--cookies" ]; then
    cookiefile=$arg
  fi
  prev=$arg
done
case "$*" in
  *--cookies-from-browser*)
    printf '# Netscape HTTP Cookie File\n' > "$cookiefile"
    exit 0
    ;;
esac
for last; do :; done
case "$*" in
  *--flat-playlist*)
    printf 'https://e/1\tNA\t1\tOne\t10\nhttps://e/2\tNA\t2\tTwo\t20\n'
    exit 0;;
  *--yes-playlist*)
    printf 'a1\thttps://e/a1\tFirst\t61\t1080\t1080\t40\n'
    printf 'a2\thttps://e/a2\tSecond\t62\t1920\t1080\t2500\n'
    exit 0;;
  *--skip-download*)
    printf 'Probe Title\n125\n1920\n1080\n2500\n'
    exit 0;;
esac
case "$last" in
  *fail*) echo "ERROR: [generic] boom" >&2; exit 1;;
  *slow*) echo "[download]   1.0% of 1MiB ETA 09:59"; exec sleep 30;;
esac
echo "[youtube] abc: Downloading webpage"
echo "[download]  42.0% of 1MiB at 1MiB/s ETA 00:01"
printf 'Song\tArtist\tAlbum\tNA\tUploader\n'
printf 'data' > mq-test.m4a
echo "$PWD/mq-test.m4a"
)";

void writescript(const std::string& filepath, const std::string& body) {
  fs::create_directories(fs::path(filepath).parent_path());
  std::ofstream(filepath) << body;
  fs::permissions(filepath, fs::perms::owner_all);
}

struct Events {
  std::mutex mu;
  std::condition_variable cv;
  std::vector<std::pair<std::string, json>> list;

  mediapipe::DownloadEmit emitter() {
    return [this](const std::string& event, const json& payload) {
      std::lock_guard<std::mutex> lock(mu);
      list.emplace_back(event, payload);
      cv.notify_all();
    };
  }
  std::vector<std::string> names() {
    std::lock_guard<std::mutex> lock(mu);
    std::vector<std::string> out;
    for (const auto& e : list) {
      out.push_back(e.first);
    }
    return out;
  }
  json last(const std::string& name) {
    std::lock_guard<std::mutex> lock(mu);
    for (auto it = list.rbegin(); it != list.rend(); ++it) {
      if (it->first == name) {
        return it->second;
      }
    }
    return nullptr;
  }
};

struct Fixture {
  fs::path dir;
  std::string resources;
  std::string cache;

  Fixture() {
    // Canonical: yt-dlp prints getcwd() paths, and /var -> /private/var on
    // macOS would otherwise defeat protectedpaths matching.
    dir = fs::canonical(fs::temp_directory_path()) / "mpnative-download";
    fs::remove_all(dir);
    resources = (dir / "resources").string();
    cache = (dir / "cache").string();
    writescript(mediapipe::resolveytdlp(resources), FAKE_YTDLP);
    const std::string ffmpeg = mediapipe::resolveffmpeg(resources);
    writescript(ffmpeg, "#!/bin/sh\nexit 0\n");
    writescript(mediapipe::resolvedeno(resources), "#!/bin/sh\nexit 0\n");
    writescript((fs::path(ffmpeg).parent_path() / "ffprobe").string(),
                "#!/bin/sh\necho \"aac,audio\"\n");
  }
  ~Fixture() { fs::remove_all(dir); }
};

} // namespace

TEST_CASE("subprocess lines, exit code, timeout") {
  std::vector<std::string> lines;
  mediapipe::SubprocessOpts opts;
  opts.argv = {"/bin/sh", "-c", "printf 'a\\r\\nb\\rc'; echo err >&2; exit 3"};
  opts.onstdoutline = [&](const std::string& line) { lines.push_back(line); };
  const auto result = mediapipe::runsubprocess(opts);
  CHECK(lines == std::vector<std::string>{"a", "b", "c"});
  CHECK(result.code == 3);
  CHECK(result.stderrtext == "err\n");

  mediapipe::SubprocessOpts slow;
  slow.argv = {"/bin/sh", "-c", "exec sleep 5"};
  slow.timeoutms = 200;
  const auto start = std::chrono::steady_clock::now();
  const auto timed = mediapipe::runsubprocess(slow);
  CHECK(timed.timedout);
  CHECK(timed.code == -1);
  CHECK(std::chrono::steady_clock::now() - start < std::chrono::seconds(4));

  mediapipe::SubprocessOpts missing;
  missing.argv = {"/nonexistent/mediapipe-binary"};
  CHECK_FALSE(mediapipe::runsubprocess(missing).spawnerror.empty());
}

TEST_CASE("DownloadManager download, cache hit, failure, probes") {
  Fixture fx;
  Events events;
  mediapipe::DownloadManager dm(fx.resources, fx.cache, events.emitter());

  json response;
  dm.startdownload("https://example.com/a", false, false,
                   [&](const json& state) { response = state; });
  CHECK(response["phase"] == "idle");
  const json ready = events.last("mq-download-ready");
  REQUIRE(ready.is_object());
  CHECK(fs::path(ready["path"].get<std::string>()).filename() == "mq-test.m4a");
  CHECK(ready["title"] == "Song");
  CHECK(ready["artist"] == "Artist");
  CHECK(ready["channel"] == "Uploader");
  CHECK(ready["audioOnly"] == true);
  const json progress = events.last("mq-download-progress");
  CHECK(progress["percent"] == 100);
  CHECK(dm.readstate()["phase"] == "ready");
  CHECK(dm.readstate()["cacheBytes"] == 4);

  const json prep = dm.startprep("https://example.com/p", false, false);
  CHECK(prep["phase"] == "downloading");
  for (int i = 0; i < 100 && events.last("mq-prep-ready").is_null(); ++i) {
    std::this_thread::sleep_for(std::chrono::milliseconds(50));
  }
  REQUIRE(events.last("mq-prep-ready").is_object());
  CHECK(dm.listprepstates()[0]["phase"] == "ready");
  const json taken = dm.takeprepready("https://example.com/p");
  CHECK(taken["duration"] == 0);
  CHECK(dm.takeprepready("https://example.com/missing").is_null());

  dm.startdownload("https://example.com/p", false, false, [](const json&) {});
  CHECK(dm.readstate()["phase"] == "ready");

  dm.startdownload("https://example.com/fail", false, false,
                   [](const json&) {});
  CHECK(events.last("mq-download-error")["message"] == "ERROR: [generic] boom");
  CHECK(dm.readstate()["phase"] == "error");

  const json meta = dm.probeduration("https://example.com/a");
  CHECK(meta["title"] == "Probe Title");
  CHECK(meta["durationsec"] == 125);
  CHECK(meta["audioonly"] == false);

  const json batch = dm.probebatch("https://example.com/list", 2);
  REQUIRE(batch["entries"].size() == 2);
  CHECK(batch["entries"][0]["audioonly"] == true);
  CHECK(batch["error"] == "");
  CHECK(events.last("mq-probe-progress")["index"] == 2);
  CHECK(events.last("mq-probe-progress")["total"] == 2);

  const json expanded = dm.expandplaylist("https://example.com/list");
  CHECK(expanded["kind"] == "playlist");
  CHECK(expanded["entries"].size() == 2);

  const json cleared = dm.cleardownloads();
  CHECK(cleared["deletedCount"] == 1);
  CHECK(cleared["freedBytes"] == 4);
}

TEST_CASE("DownloadManager clearunuseddownloads keeps the playing file") {
  Fixture fx;
  Events events;
  mediapipe::DownloadManager dm(fx.resources, fx.cache, events.emitter());
  fs::create_directories(fx.cache);
  const fs::path keep = fs::path(fx.cache) / "mq-keep.m4a";
  const fs::path drop = fs::path(fx.cache) / "mq-drop.m4a";
  std::ofstream(keep) << "keep";
  std::ofstream(drop) << "drop";
  dm.seedregistryready("https://example.com/keep",
                       mediapipe::RegistryEntry{keep.string(), "Keep"});
  dm.seedregistryready("https://example.com/drop",
                       mediapipe::RegistryEntry{drop.string(), "Drop"});
  const json taken = dm.takeprepready("https://example.com/keep");
  REQUIRE(taken.is_object());
  const json cleared = dm.clearunuseddownloads({"https://example.com/keep"},
                                               "https://example.com/keep");
  CHECK(fs::exists(keep));
  CHECK_FALSE(fs::exists(drop));
  CHECK(cleared["deletedCount"].get<int>() >= 1);
}

TEST_CASE("DownloadManager cancel stops the child without an error event") {
  Fixture fx;
  Events events;
  mediapipe::DownloadManager dm(fx.resources, fx.cache, events.emitter());

  std::thread worker([&] {
    dm.startdownload("https://example.com/slow", false, false,
                     [](const json&) {});
  });
  {
    std::unique_lock<std::mutex> lock(events.mu);
    events.cv.wait_for(lock, std::chrono::seconds(10), [&] {
      for (const auto& e : events.list) {
        if (e.first == "mq-download-progress" && e.second["percent"] == 1) {
          return true;
        }
      }
      return false;
    });
  }
  const auto start = std::chrono::steady_clock::now();
  dm.canceldownload();
  worker.join();
  CHECK(std::chrono::steady_clock::now() - start < std::chrono::seconds(6));
  const auto names = events.names();
  CHECK(std::find(names.begin(), names.end(), "mq-download-error") ==
        names.end());
  CHECK(dm.readstate()["phase"] == "idle");
}

TEST_CASE("DownloadManager shutdown joins a running prep worker") {
  Fixture fx;
  Events events;
  mediapipe::DownloadManager dm(fx.resources, fx.cache, events.emitter());
  CHECK(dm.startprep("https://example.com/slow", false, false)["phase"] ==
        "downloading");
  {
    std::unique_lock<std::mutex> lock(events.mu);
    const bool started =
        events.cv.wait_for(lock, std::chrono::seconds(10), [&] {
          for (const auto& event : events.list) {
            if (event.first == "mq-prep-progress" &&
                event.second["percent"] == 1) {
              return true;
            }
          }
          return false;
        });
    REQUIRE(started);
  }
  const auto start = std::chrono::steady_clock::now();
  dm.shutdown();
  CHECK(std::chrono::steady_clock::now() - start < std::chrono::seconds(8));
  dm.shutdown();
  const json after =
      dm.startprep("https://example.com/after-shutdown", false, false);
  CHECK(after["url"] != "https://example.com/after-shutdown");
}

TEST_CASE("youtube jobs share one cookie snapshot") {
  Fixture fx;
  Events events;
  mediapipe::DownloadManager dm(fx.resources, fx.cache, events.emitter());
  dm.setcookiesbrowser("chrome");
  dm.startdownload("https://example.com/a", false, false, [](const json&) {});
  const std::string watch = "https://www.youtube.com/watch?v=abcdefghijk";
  dm.startdownload(watch, false, false, [](const json&) {});
  CHECK(events.last("mq-download-ready").is_object());
  dm.startdownload(watch, false, false, [](const json&) {});
  dm.setcookiesbrowser("firefox");
  dm.startdownload(watch, false, false, [](const json&) {});

  std::ifstream in(fs::path(fx.cache) / "invocations.log");
  std::string line;
  int exports = 0;
  int jars = 0;
  bool exampleusedcookies = false;
  while (std::getline(in, line)) {
    const bool exportline =
        line.find("--cookies-from-browser") != std::string::npos;
    if (exportline) {
      exports += 1;
    } else if (line.find("--cookies ") != std::string::npos) {
      jars += 1;
    }
    if (line.find("example.com") != std::string::npos &&
        line.find("--cookies") != std::string::npos) {
      exampleusedcookies = true;
    }
  }
  CHECK(exports == 2);
  CHECK(jars == 3);
  CHECK_FALSE(exampleusedcookies);
  CHECK(fs::is_regular_file(fs::path(fx.cache) / "ytdlp-home" / "cookies.txt"));
}

TEST_CASE("missing sidecars fail loud") {
  const fs::path dir = fs::temp_directory_path() / "mpnative-nobins";
  fs::remove_all(dir);
  Events events;
  mediapipe::DownloadManager dm((dir / "res").string(),
                                (dir / "cache").string(), events.emitter());
  dm.startdownload("https://example.com/a", false, false, [](const json&) {});
  const std::string message =
      events.last("mq-download-error")["message"].get<std::string>();
  CHECK(message.rfind("yt-dlp binary missing: ", 0) == 0);
  CHECK_THROWS_WITH_AS(dm.probeduration("https://example.com/a"),
                       doctest::Contains("Run yarn fetch-binaries"),
                       std::runtime_error);
  fs::remove_all(dir);
}

#endif
