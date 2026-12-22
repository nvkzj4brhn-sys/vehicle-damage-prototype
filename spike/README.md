# Node-beam crash spike
Headless feasibility test, not a game: 312 nodes / 2098 elasto-plastic breakable beams, 1400 kg.

    g++ -O3 -march=native -ffast-math -fno-finite-math-only spike.cpp -o spike
    ./spike            # crash tests + timestep convergence
    ./spike perf       # throughput benchmark
    python3 render.py  # crash_results.png (needs matplotlib)

Not included: suspension, tires, drivetrain, steering, car-to-car contact, self-collision, skinned mesh, rendering loop.
Front beam strength (6000 N) was hand-tuned to give a plausible 56 km/h crush depth; it is not validated against test data.
