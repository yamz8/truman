// Two scenes for the README. Both are paused so their clocks stay at the same moment on slower machines.
export default async (page, [base, directory]) => {
  const wait = async expression => {
    const end = Date.now() + 45000
    while (!await page.eval(expression)) {
      if (Date.now() > end) throw new Error("Timed out waiting for " + expression)
      await page.sleep(100)
    }
  }
  const open = async link => {
    await page.open(base + "#v=1&code=truman&speed=0&" + link)
    await wait('document.querySelector("#time").innerText.includes(":") && document.querySelector("#journey").hidden')
  }
  await open("people=1000&skip=12600")
  await page.eval('document.getElementById("cinema").click()')
  await wait('document.getElementById("shot-title").innerText === "Echo Bridge"')
  await page.sleep(650)
  await page.shot(directory + "/cinema.png")

  await open("people=2000&changes=c2y_83o.c34.c35&skip=10500&person=7")
  await page.eval('document.getElementById("compare").click()')
  await wait('document.getElementById("preparing").hidden')
  await page.eval('document.getElementById("dawn").click()')
  await wait('document.getElementById("fork-time").innerText === "Tuesday 06:00"')
  await page.sleep(600)
  await page.shot(directory + "/futures.png")
}
