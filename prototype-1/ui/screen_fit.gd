class_name ScreenFit
extends RefCounted
## Integer scaling where it fits, fractional on small screens.


static func apply(window: Window) -> void:
	if window == null:
		return
	var size := DisplayServer.window_get_size()
	if size.x <= 0 or size.y <= 0:
		return
	var factor := minf(float(size.x) / 480.0, float(size.y) / 270.0)
	window.content_scale_stretch = Window.CONTENT_SCALE_STRETCH_INTEGER if factor >= 2.0 \
		else Window.CONTENT_SCALE_STRETCH_FRACTIONAL
