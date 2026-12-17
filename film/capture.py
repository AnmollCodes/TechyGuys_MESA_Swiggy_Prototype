"""Capture every frame of the film by setting its clock.

The page renders a frame for an exact time and hands back JPEG bytes, so
frames are produced in batches rather than one screenshot round trip each.
Determinism matters more than speed here: two runs of this produce byte
identical frames, which is what makes a re-encode safe after a text fix.
"""
import asyncio
import base64
import json
import os
import sys
import time
from pathlib import Path

FILM_DIR = Path(__file__).resolve().parent
OUT = FILM_DIR / "frames"
BATCH = 12


async def capture() -> int:
    """Walk the film frame by frame, writing JPEGs to OUT."""
    from playwright.async_api import async_playwright
    script = json.loads((FILM_DIR / "script.json").read_text(encoding="utf-8"))
    fps = script["fps"]
    total_frames = int(round(script["total"] * fps))

    async with async_playwright() as play:
        browser = await play.chromium.launch(args=["--force-device-scale-factor=1"])
        page = await browser.new_page(viewport={"width": 1920, "height": 1080})
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto((FILM_DIR / "film.html").as_uri())
        await page.wait_for_function("window.READY === true", timeout=20000)

        started, done = time.time(), 0
        while done < total_frames:
            count = min(BATCH, total_frames - done)
            chunk = await page.evaluate(
                "a => batch(a[0], a[1], a[2])", [done, count, fps])
            for offset, data in enumerate(chunk):
                OUT.mkdir(parents=True, exist_ok=True)
                path = OUT / ("f%05d.jpg" % (done + offset))
                with open(path, "wb") as handle:
                    handle.write(base64.b64decode(data))
            done += count
            if done % 480 == 0 or done == total_frames:
                rate = done / (time.time() - started)
                print("  %d/%d  %.0f fps  eta %.0fs"
                      % (done, total_frames, rate, (total_frames - done) / rate),
                      flush=True)

        await browser.close()
        print(json.dumps({"frames": done, "errors": errors[:5],
                          "seconds": round(done / fps, 1)}))
        return 1 if errors else 0


sys.exit(asyncio.run(capture()))
