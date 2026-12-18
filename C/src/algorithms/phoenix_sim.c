#include "algorithms/phoenix_sim.h"
#include <math.h>
#include <stddef.h>

#define PI 3.14159265358979323846f
#define MAX_GENERATION 0x1fffffu

typedef struct {
    float x, y, z, vx, vy, target_x, target_y;
    float heading, speed, turn_rate, timer, tilt, yaw, bank, scale;
    uint32_t rng, generation;
    int active;
} PhoenixSim;

static PhoenixSim birds[PHOENIX_MAX];
static PhoenixRenderData output[PHOENIX_MAX];
static float min_x = -3, min_y = -2, max_x = 3, max_y = 2;
static uint32_t seed = 1, serial;
static int count;
_Static_assert(sizeof(PhoenixRenderData) == 32, "Phoenix render ABI must be 8 words");
_Static_assert(offsetof(PhoenixRenderData, handle) == 28, "Phoenix handle must be word 7");

static float clampf(float x, float lo, float hi) { return fminf(hi, fmaxf(lo, x)); }
static float wrap(float a) {
    while (a > PI) a -= 2 * PI;
    while (a < -PI) a += 2 * PI;
    return a;
}
static float random01(PhoenixSim *b) {
    b->rng ^= b->rng << 13; b->rng ^= b->rng >> 17; b->rng ^= b->rng << 5;
    return (float)(b->rng >> 8) / 16777216.0f;
}
static uint32_t handle_for(int i) { return (birds[i].generation << 10) | (uint32_t)(i + 1); }
static void next_generation(PhoenixSim *b) { b->generation = b->generation % MAX_GENERATION + 1; }
static void waypoint(PhoenixSim *b) {
    /* Pick the opposite half of the flight area, so paths cover visible distance. */
    float nx = random01(b), ny = random01(b);
    if (b->x > (min_x + max_x) * .5f) nx *= .25f;
    else nx = .75f + nx * .25f;
    b->target_x = min_x + (.08f + nx * .84f) * (max_x - min_x);
    b->target_y = min_y + (.20f + ny * .60f) * (max_y - min_y);
    b->timer = 0;
}
static void publish(void) {
    int n = 0;
    for (int i = 0; i < PHOENIX_MAX; i++) {
        PhoenixSim *b = &birds[i];
        if (!b->active) continue;
        output[n++] = (PhoenixRenderData){b->x,b->y,b->z,b->tilt,b->yaw,b->bank,b->scale,handle_for(i)};
    }
    count = n;
}
void phoenixsim_init(uint32_t new_seed) {
    seed = new_seed ? new_seed : 1;
    serial = 0;
    for (int i = 0; i < PHOENIX_MAX; i++) {
        birds[i].active = 0;
        next_generation(&birds[i]);
    }
    publish();
}
void phoenixsim_set_bounds(float x0, float y0, float x1, float y1) {
    if (!isfinite(x0) || !isfinite(y0) || !isfinite(x1) || !isfinite(y1) ||
        x1 - x0 < 1 || y1 - y0 < 1 || fabsf(x0) > 1000 || fabsf(x1) > 1000 ||
        fabsf(y0) > 1000 || fabsf(y1) > 1000) return;
    min_x=x0; min_y=y0; max_x=x1; max_y=y1;
    for (int i = 0; i < PHOENIX_MAX; i++) if (birds[i].active) {
        birds[i].x = clampf(birds[i].x,min_x,max_x);
        birds[i].y = clampf(birds[i].y,min_y,max_y);
        waypoint(&birds[i]);
    }
    publish();
}
uint32_t phoenixsim_spawn(float x, float y, float z, float scale) {
    if (!isfinite(x) || !isfinite(y) || !isfinite(z) || !isfinite(scale) || scale <= 0) return 0;
    for (int i = 0; i < PHOENIX_MAX; i++) {
        PhoenixSim *b = &birds[i];
        if (b->active) continue;
        uint32_t generation = b->generation ? b->generation : 1;
        *b = (PhoenixSim){0};
        b->generation = generation;
        b->active = 1;
        b->rng = seed ^ (++serial * 0x9e3779b9u);
        if (!b->rng) b->rng = 1;
        b->x = clampf(x,min_x,max_x); b->y = clampf(y,min_y,max_y);
        b->z = clampf(z,-.25f,.25f); b->scale = scale;
        b->speed = 1.15f + random01(b) * .7f;
        b->turn_rate = 1.5f + random01(b) * .8f;
        waypoint(b);
        b->heading = atan2f(b->target_y-b->y,b->target_x-b->x);
        b->vx = cosf(b->heading) * b->speed;
        b->vy = sinf(b->heading) * b->speed;
        b->yaw = b->vx < 0 ? PI : 0;
        b->tilt = .30f * sinf(b->heading);
        publish();
        return handle_for(i);
    }
    return 0;
}
void phoenixsim_remove(uint32_t handle) {
    unsigned slot = (handle & 1023u);
    if (!slot || slot > PHOENIX_MAX) return;
    PhoenixSim *b = &birds[slot-1];
    if (!b->active || handle_for((int)slot-1) != handle) return;
    b->active = 0;
    next_generation(b);
    publish();
}
void phoenixsim_step(float dt) {
    if (!isfinite(dt) || dt <= 0 || !count) return;
    dt = fminf(dt,.25f);
    const int steps = (int)ceilf(dt * 120);
    const float h = dt / steps;
    const float velocity_blend = 1 - expf(-4*h), pose_blend = 1 - expf(-7*h);
    for (int k = 0; k < steps; k++) for (int i = 0; i < PHOENIX_MAX; i++) {
        PhoenixSim *b = &birds[i];
        if (!b->active) continue;
        b->timer += h;
        float dx = b->target_x - b->x, dy = b->target_y - b->y;
        float distance = hypotf(dx,dy);
        if (distance < .45f || b->timer > 10) {
            waypoint(b);
            dx = b->target_x - b->x; dy = b->target_y - b->y;
            distance = hypotf(dx,dy);
        }
        const float wanted = atan2f(dy,dx);
        const float turn = clampf(wrap(wanted-b->heading),-b->turn_rate*h,b->turn_rate*h);
        b->heading = wrap(b->heading+turn);
        float speed = b->speed * clampf(distance / 1.1f,.25f,1);
        b->vx += (cosf(b->heading)*speed-b->vx)*velocity_blend;
        b->vy += (sinf(b->heading)*speed-b->vy)*velocity_blend;
        b->x = clampf(b->x+b->vx*h,min_x,max_x);
        b->y = clampf(b->y+b->vy*h,min_y,max_y);
        /* Emergency edge guard. Normal legs slow before their inset waypoint. */
        if ((b->x <= min_x && b->vx < 0) || (b->x >= max_x && b->vx > 0)) b->vx = 0;
        if ((b->y <= min_y && b->vy < 0) || (b->y >= max_y && b->vy > 0)) b->vy = 0;
        /* Turn through depth on reversals and keep the animated bird upright. */
        const float yaw = atan2f(fabsf(b->vy), b->vx);
        const float tilt = .30f * clampf(b->vy / b->speed, -1, 1);
        b->tilt += (tilt-b->tilt)*pose_blend;
        b->yaw += (yaw-b->yaw)*pose_blend;
        b->bank += (clampf(-turn/h*.09f,-.2f,.2f)-b->bank)*pose_blend;
    }
    publish();
}
const PhoenixRenderData *phoenixsim_get_render_ptr(void) { return output; }
int phoenixsim_get_count(void) { return count; }
int phoenixsim_get_stride(void) { return sizeof(PhoenixRenderData)/sizeof(float); }
