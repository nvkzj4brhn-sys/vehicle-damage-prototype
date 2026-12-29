// The lasting harm on a car as plain numbers, so that it can be put away and driven on another day: for every beam how long it wants to be,
// how much it has bent and whether it still holds; which nodes have folded; and what the engine, the radiator and the tires have been through.
// Where the nodes are is not among it: that is known from `sim_positions`, and given back with `sim_spot`.
#include "world.h"

namespace { constexpr int kOnce = 18; }  // numbers for the whole car, in the order of ONCE in web/src/kept.ts

int World::keptSize(int k) const { const Car& c = cars[k]; return (c.endBeam - c.firstBeam) * 2 + (c.endNode - c.firstNode) + kOnce; }

void World::keep(int k, float* out) const {
  const Car& c = cars[k];
  for (int i = c.firstBeam; i < c.endBeam; i++) {  // a broken one: less than nothing bent
    const Beam& b = beams[i]; const int l = lane_[i]; const bool packed = l >= 0 && b.alive;
    *out++ = float((packed ? double(quads_[l / 4].rest[l % 4]) : b.restLength) - newBeams_[i].restLength); *out++ = b.alive ? float(packed ? double(quads_[l / 4].strain[l % 4]) : b.strain) : -1.0f;
  }
  for (int i = c.firstNode; i < c.endNode; i++) *out++ = nodes[i].buckled;
  double torn = 0; for (int i : c.engineBeams) torn += beams[i].alive ? std::min(strainOf(i), 0.5) : 1;  // as in engineHealth
  const double held = c.engineBeams.empty() ? 1 : c.spare + (1 - c.spare) * std::clamp(1 - (torn / c.engineBeams.size() - 0.03) / 0.9, 0.0, 1.0);
  const float once[10] = {float(c.water), float(c.cooked), float(c.burnt), float(c.drowned), float(c.fuel), float(c.hole), float(held), float(c.leak), float(c.broken), float(c.touched)};
  std::copy(once, once + 10, out);
  for (int i = 0; i < 4; i++) { const bool has = i < int(c.wheels.size()); out[10 + i] = has ? float(c.wheels[i].air) : 1; out[14 + i] = has ? float(c.wheels[i].askew) : 0; }
}

// Onto a car that has just been made as good as new. What is in the tank, and a hole that a fire made, is up to whoever turns the fuel on.
void World::harm(int k, const float* in) {
  Car& c = cars[k]; const float* folded = in + (c.endBeam - c.firstBeam) * 2; const float* once = folded + (c.endNode - c.firstNode);
  for (int i = c.firstNode; i < c.endNode; i++) if (folded[i - c.firstNode] > 0) buckle(i);
  c.broken = 0;
  for (int i = c.firstBeam; i < c.endBeam; i++, in += 2) {
    Beam& b = beams[i]; const int l = lane_[i]; b.restLength += in[0];
    if (in[1] < 0) {
      b.alive = false; c.broken++;
      if (l >= 0) { Quad& q = quads_[l / 4]; const int n = l % 4; q.stiffness[n] = q.softness[n] = q.damping[n] = q.squash[n] = 0; q.longest[n] = q.wear[n] = 1e9f; }
      continue;
    }
    b.strain = in[1];
    if (l >= 0) { quads_[l / 4].rest[l % 4] = float(b.restLength); quads_[l / 4].strain[l % 4] = in[1]; }
  }
  c.water = once[0]; c.cooked = once[1]; c.burnt = once[2]; c.drowned = once[3] > 0;
  for (int i = 0; i < 4 && i < int(c.wheels.size()); i++) c.wheels[i].air = once[10 + i];
}
