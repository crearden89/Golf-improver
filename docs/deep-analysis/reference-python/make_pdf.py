import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome")
        pg = await b.new_page()
        await pg.goto("file:///home/claude/work/report.html"); await pg.wait_for_timeout(500)
        h = await pg.evaluate("document.querySelector('.page').scrollHeight")
        print("page content height px", h, "(A4 = 1123 px)")
        await pg.pdf(path="out/Cam golf player report 13 Dec 2026.pdf", format="A4", print_background=True,
                     margin={"top": "0", "bottom": "0", "left": "0", "right": "0"})
        await b.close()
asyncio.run(main())
