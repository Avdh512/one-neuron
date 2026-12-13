shader_type canvas_item;
// One light texture pass for the whole valley. No 2D light nodes.

uniform vec4 tint : source_color = vec4(0.0509804, 0.0431373, 0.0784314, 1.0);
uniform float darkness = 0.0;
uniform vec2 light_pos[4];
uniform float light_strength[4];
uniform vec2 world_size = vec2(320.0, 240.0);
uniform sampler2D light_tex : filter_nearest, repeat_disable;

void fragment() {
	vec2 px = UV * world_size;
	float lit = 0.0;
	for (int i = 0; i < 4; i++) {
		if (light_strength[i] <= 0.001) {
			continue;
		}
		vec2 d = (px - light_pos[i]) / 64.0 + 0.5;
		if (d.x >= 0.0 && d.x <= 1.0 && d.y >= 0.0 && d.y <= 1.0) {
			lit = max(lit, texture(light_tex, d).a * light_strength[i]);
		}
	}
	float a = darkness * (1.0 - clamp(lit, 0.0, 1.0));
	COLOR = vec4(tint.rgb, a);
}
