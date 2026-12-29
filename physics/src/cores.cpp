// The helpers wait for work by looking for it, as it comes several thousand times a second, and go to sleep when none has come for a while.
#include "cores.h"
#ifdef __EMSCRIPTEN_PTHREADS__
#include <algorithm>
#include <atomic>
#include <cstdint>
#include <cstdlib>
#include <new>
#define API extern "C" __attribute__((used, visibility("default")))

namespace {
constexpr int kPatience = 100000;                     // looks before a helper sleeps: a tenth of a millisecond or more, longer than a step works on one core in between
std::atomic<uint64_t> ticket{0};                      // which work (32 bits), how many pieces it has (16) and the next one (16), in one number: nobody can take a piece of work that is over
std::atomic<int> done{0}, asleep{0}, helpers{0}, bell{0}, wanted{0};
void (*doing)(void*, int) = nullptr; void* with = nullptr;
bool take() {  // one piece, if there is one
  uint64_t t = ticket.load(std::memory_order_acquire);
  while ((t & 0xffff) < (t >> 16 & 0xffff)) if (ticket.compare_exchange_weak(t, t + 1, std::memory_order_acq_rel)) { doing(with, int(t & 0xffff)); done.fetch_add(1, std::memory_order_release); return true; }
  return false;
}
// The allocator is not made for several at once.
std::atomic_flag heap = ATOMIC_FLAG_INIT;
struct Heap { Heap() { while (heap.test_and_set(std::memory_order_acquire)) {} } ~Heap() { heap.clear(std::memory_order_release); } };
}
void* operator new(size_t n) { Heap h; return std::malloc(n ? n : 1); }
void operator delete(void* p) noexcept { Heap h; std::free(p); }
void operator delete(void* p, size_t) noexcept { Heap h; std::free(p); }

int cores::hands() { return std::min(helpers.load(std::memory_order_relaxed), wanted.load(std::memory_order_relaxed)) + 1; }
void cores::share(int many, void (*work)(void*, int), void* what) {
  doing = work; with = what; done.store(0, std::memory_order_relaxed);
  ticket.store(((ticket.load(std::memory_order_relaxed) >> 32) + 1) << 32 | uint64_t(many) << 16, std::memory_order_seq_cst);
  if (asleep.load(std::memory_order_seq_cst) > 0) { bell.fetch_add(1); __builtin_wasm_memory_atomic_notify(reinterpret_cast<int*>(&bell), many - 1); }
  while (take()) {}
  while (done.load(std::memory_order_acquire) < many) {}
}
// A helper's whole life. The page starts each in a worker of its own.
API void cores_help() {
  const int me = helpers.fetch_add(1);
  for (int idle = 0;;) {
    if (const int n = wanted.load(); me >= n) { __builtin_wasm_memory_atomic_wait32(reinterpret_cast<int*>(&wanted), n, -1); continue; }  // not needed for now
    if (take()) { idle = 0; continue; }
    if (++idle < kPatience) continue;
    const int was = bell.load(); asleep.fetch_add(1);
    const uint64_t t = ticket.load(); if ((t & 0xffff) >= (t >> 16 & 0xffff)) __builtin_wasm_memory_atomic_wait32(reinterpret_cast<int*>(&bell), was, -1);
    asleep.fetch_sub(1); idle = 0;
  }
}
// How many of them are to be used.
API void cores_use(int n) { wanted.store(n); __builtin_wasm_memory_atomic_notify(reinterpret_cast<int*>(&wanted), -1); }
API int cores_ready() { return helpers.load(); }
#else
int cores::hands() { return 1; }
void cores::share(int many, void (*work)(void*, int), void* with) { for (int i = 0; i < many; i++) work(with, i); }
#endif
