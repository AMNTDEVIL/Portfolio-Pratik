#ifndef PHOENIX_SIM_H
#define PHOENIX_SIM_H
#include <stdint.h>
#include "algorithms/anim.h"

#define PHOENIX_MAX 1000
/* Float32 world units/radians, except the final uint32 handle. Borrowed static buffer.
 * JS reads words 0..6 through HEAPF32 and word 7 through HEAPU32. Never free it. */
typedef struct {
    float x, y, z, tilt, yaw, bank, scale;
    uint32_t handle;
} PhoenixRenderData;

EXPORT void phoenixsim_init(uint32_t seed);
EXPORT void phoenixsim_set_bounds(float min_x, float min_y, float max_x, float max_y);
/* Returns a generation-checked handle, or zero on invalid input/full capacity. */
EXPORT uint32_t phoenixsim_spawn(float x, float y, float z, float scale);
EXPORT void phoenixsim_remove(uint32_t handle);
/* Seconds, capped at .25 as a safety guard; dashboard retains its existing .05 cap. */
EXPORT void phoenixsim_step(float dt);
EXPORT const PhoenixRenderData *phoenixsim_get_render_ptr(void);
EXPORT int phoenixsim_get_count(void);
EXPORT int phoenixsim_get_stride(void);
#endif
