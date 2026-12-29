#pragma once
// Work shared out among several cores of the processor. Without shared memory everything runs in turn on the one there is, with the same results.
#include <type_traits>
namespace cores {
int hands();   // how many work, with the one that asks
void share(int many, void (*work)(void*, int), void* with);
// Calls f(0) to f(many - 1), each once, in any order and on any core, and comes back when all are done.
template <class F> void each(int many, F&& f) { if (many < 2 || hands() < 2) { for (int i = 0; i < many; i++) f(i); return; } share(many, [](void* w, int i) { (*static_cast<std::remove_reference_t<F>*>(w))(i); }, &f); }
}
