"""Render the business case to PDF with a running footer.

Page margins live here rather than in the stylesheet because the renderer
needs the bottom margin to place the footer, and a CSS page box would leave
it sitting on top of the last line of body text.
"""
import asyncio
import sys
from pathlib import Path
from playwright.async_api import async_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SRC = (REPO_ROOT / "docs" / "business-case.html").as_uri()
OUT = REPO_ROOT / "docs" / "MESA_Campus_Business_Case.pdf"
FOOTER = (
    "<div style=\"width:100%;font-family:'Fira Sans',sans-serif;font-size:7.4pt;"
    "color:#948D86;padding:0 18mm;display:flex;justify-content:space-between;\">"
    "<span>MESA Campus, business case for the Swiggy Food for Thought Challenge 2.0</span>"
    "<span><span class='pageNumber'></span> of <span class='totalPages'></span></span></div>"
)


async def render() -> int:
    """Open the document, report any page error, and write the PDF."""
    async with async_playwright() as play:
        browser = await play.chromium.launch()
        page = await browser.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto(SRC)
        await page.wait_for_timeout(800)
        await page.pdf(
            path=str(OUT), format="A4", print_background=True,
            display_header_footer=True, header_template="<div></div>",
            footer_template=FOOTER,
            margin={"top": "19mm", "bottom": "21mm", "left": "18mm", "right": "18mm"},
        )
        await browser.close()
        print("render errors:", errors or "none")
        return 1 if errors else 0


sys.exit(asyncio.run(render()))
