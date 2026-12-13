# 生成主屏幕图标：玉绿底，白色圆里一个对勾
import math, sys, cairocffi as cairo
OUT = sys.argv[1]
def draw(size, path, safe=1.0):
    s = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size); c = cairo.Context(s)
    g = cairo.LinearGradient(0, 0, 0, size); g.add_color_stop_rgb(0, 0x16/255, 0x9A/255, 0x78/255); g.add_color_stop_rgb(1, 0x0A/255, 0x7A/255, 0x5E/255)
    c.set_source(g); c.rectangle(0, 0, size, size); c.fill()
    k = size * safe; cx = cy = size / 2
    # 外圈淡环
    c.set_source_rgba(1, 1, 1, 0.16); c.set_line_width(k * 0.035); c.arc(cx, cy, k * 0.355, 0, 2 * math.pi); c.stroke()
    # 白色实心圆
    c.set_source_rgb(1, 1, 1); c.arc(cx, cy, k * 0.285, 0, 2 * math.pi); c.fill()
    # 对勾
    c.set_source_rgb(0x0C/255, 0x84/255, 0x66/255); c.set_line_width(k * 0.062); c.set_line_cap(cairo.LINE_CAP_ROUND); c.set_line_join(cairo.LINE_JOIN_ROUND)
    c.move_to(cx - k * 0.125, cy + k * 0.005); c.line_to(cx - k * 0.035, cy + k * 0.095); c.line_to(cx + k * 0.13, cy - k * 0.095); c.stroke()
    s.write_to_png(path)
draw(180, OUT + '/icon-180.png'); draw(192, OUT + '/icon-192.png'); draw(512, OUT + '/icon-512.png'); draw(512, OUT + '/icon-maskable.png', 0.8); draw(1024, OUT + '/icon-1024.png')
print('icons ok')
