extends SceneTree
## One-off: build data/theme.tres from ThemeFactory (run headless, then quit).

func _init() -> void:
	var font: Font = load("res://assets/font/Silkscreen-Regular.ttf")
	var theme: Theme = ThemeFactory.make_theme(font)
	var err: Error = ResourceSaver.save(theme, "res://data/theme.tres")
	print("THEME SAVE err=", err)
	quit(0 if err == OK else 1)
