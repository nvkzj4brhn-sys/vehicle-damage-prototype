// What pieces.cpp and dummy.cpp share: how a rigid piece turns and moves.
#pragma once
#include "world.h"
#include <algorithm>

inline Vec3 turned(const Piece& p, Vec3 l) { return p.axis[0] * l.x + p.axis[1] * l.y + p.axis[2] * l.z; }
inline Vec3 local(const Piece& p, Vec3 v) { return {dot(p.axis[0], v), dot(p.axis[1], v), dot(p.axis[2], v)}; }
inline Vec3 speedAt(const Piece& p, Vec3 at) { return p.asleep ? Vec3{} : p.speed + cross(p.spin, at - p.at); }
void orient(Piece& p);
double ease(const Piece& p, Vec3 r);
