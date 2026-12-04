// Tests for merge.h, compiled and run by test/diarize/merge.test.ts. Prints "ok" or the first failure.
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include "merge.h"

using verbatim::Cluster;
using verbatim::MergeParams;
using verbatim::mergeClusters;

static int failures = 0;
#define EXPECT_EQ(a, b, what) do { if ((a) != (b)) { std::printf("FAIL %s: %d != %d\n", what, int(a), int(b)); failures++; } } while (0)

/** a unit vector at `deg` degrees in the plane: cosine between two is cos(difference) */
static std::vector<float> at(double deg) { double r = deg * M_PI / 180; return {float(std::cos(r)), float(std::sin(r)), 0}; }

int main() {
  MergeParams p; p.merge = 0.7f; p.fold = 0.4f; p.minVoiceMs = 10000;

  {  // two clusters of one voice (cos 0.94) become one, under the one that spoke more
    auto m = mergeClusters({{0, 30000, at(0)}, {1, 60000, at(20)}}, p);
    EXPECT_EQ(m[0], 1, "alike merged into the longer"); EXPECT_EQ(m[1], 1, "longer keeps its id");
  }
  {  // two people (cos 0.17) stay two
    auto m = mergeClusters({{0, 30000, at(0)}, {1, 60000, at(80)}}, p);
    EXPECT_EQ(m[0], 0, "different stay"); EXPECT_EQ(m[1], 1, "different stay");
  }
  {  // merging goes on: A~B, then (A+B)~C
    auto m = mergeClusters({{0, 30000, at(0)}, {1, 30000, at(30)}, {2, 30000, at(60)}, {3, 30000, at(150)}}, p);
    EXPECT_EQ(m[0], m[1], "chain 0-1"); EXPECT_EQ(m[1], m[2], "chain 1-2"); EXPECT_EQ(m[3], 3, "far one stays");
  }
  {  // a fragment that sounds like a big voice (cos 0.5) joins it
    auto m = mergeClusters({{0, 60000, at(0)}, {1, 3000, at(60)}, {2, 60000, at(150)}}, p);
    EXPECT_EQ(m[1], 0, "fragment folded into the nearest big voice");
  }
  {  // a quiet patient who sounds like no one (cos 0.17) keeps their own voice
    auto m = mergeClusters({{0, 60000, at(0)}, {1, 3000, at(80)}, {2, 60000, at(170)}}, p);
    EXPECT_EQ(m[1], 1, "quiet distinct speaker kept");
  }
  {  // a fragment never folds into another fragment
    auto m = mergeClusters({{0, 4000, at(0)}, {1, 3000, at(60)}}, p);
    EXPECT_EQ(m[0], 0, "small stays"); EXPECT_EQ(m[1], 1, "small stays");
  }
  {  // no centroid: left alone
    auto m = mergeClusters({{0, 60000, at(0)}, {1, 2000, {}}}, p);
    EXPECT_EQ(m[1], 1, "no centroid untouched");
  }
  {  // off by default
    auto m = mergeClusters({{0, 30000, at(0)}, {1, 60000, at(1)}}, MergeParams{});
    EXPECT_EQ(m[0], 0, "off"); EXPECT_EQ(m[1], 1, "off");
  }
  if (!failures) std::puts("ok");
  return failures ? 1 : 0;
}
