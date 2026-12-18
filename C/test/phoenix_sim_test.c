#include "algorithms/phoenix_sim.h"
#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

static PhoenixRenderData simulate(int hz) {
    phoenixsim_init(123);
    phoenixsim_set_bounds(-6,-4,6,4);
    assert(phoenixsim_spawn(0,0,0,1));
    for (int i=0;i<3*hz;i++) phoenixsim_step(1.0f/hz);
    return phoenixsim_get_render_ptr()[0];
}
int main(void) {
    PhoenixRenderData a=simulate(30), b=simulate(60), c=simulate(144);
    assert(hypotf(a.x-b.x,a.y-b.y)<.03f);
    assert(hypotf(c.x-b.x,c.y-b.y)<.03f);
    assert(hypotf(a.x,a.y)>1.5f);
    phoenixsim_init(123);
    phoenixsim_set_bounds(-3,-2,3,2);
    uint32_t id=phoenixsim_spawn(0,0,0,1);
    assert(id && phoenixsim_get_count()==1 && phoenixsim_get_stride()==8);
    PhoenixRenderData unchanged=phoenixsim_get_render_ptr()[0];
    phoenixsim_step(0); phoenixsim_step(-1); phoenixsim_step(NAN);
    assert(memcmp(&unchanged,phoenixsim_get_render_ptr(),sizeof unchanged)==0);
    assert(!phoenixsim_spawn(NAN,0,0,1));
    assert(!phoenixsim_spawn(0,0,0,-1));
    for (int i=0;i<18000;i++) {
        PhoenixRenderData before=phoenixsim_get_render_ptr()[0];
        phoenixsim_step(1.0f/60);
        PhoenixRenderData after=phoenixsim_get_render_ptr()[0];
        assert(isfinite(after.x) && isfinite(after.tilt) && isfinite(after.yaw));
        assert(fabsf(after.tilt) <= .301f && fabsf(after.bank) <= .201f);
        assert(after.x>=-3 && after.x<=3 && after.y>=-2 && after.y<=2);
        assert(hypotf(after.x-before.x,after.y-before.y)<=1.85f/60+.0001f);
    }
    phoenixsim_remove(id);
    assert(phoenixsim_get_count()==0);
    uint32_t fresh=phoenixsim_spawn(0,0,0,1);
    assert(fresh && fresh!=id);
    phoenixsim_remove(id);
    assert(phoenixsim_get_count()==1);
    phoenixsim_init(123);
    id=phoenixsim_spawn(0,0,0,1);
    phoenixsim_remove(fresh);
    assert(phoenixsim_get_count()==1);
    for (int i=1;i<PHOENIX_MAX;i++) assert(phoenixsim_spawn(0,0,0,1));
    assert(!phoenixsim_spawn(0,0,0,1));
    assert(phoenixsim_get_count()==PHOENIX_MAX);
    phoenixsim_step(.05f);
    const PhoenixRenderData *data=phoenixsim_get_render_ptr();
    assert(hypotf(data[0].x-data[1].x,data[0].y-data[1].y)>.001f);
    phoenixsim_set_bounds(-2,-1,2,1);
    for (int i=0;i<PHOENIX_MAX;i++) assert(data[i].x>=-2 && data[i].x<=2 && data[i].y>=-1 && data[i].y<=1);
    phoenixsim_remove(id);
    assert(phoenixsim_get_count()==PHOENIX_MAX-1);
    puts("Phoenix simulation: dt equivalence, smooth movement, bounds, independence, capacity and stale handles passed");
}
