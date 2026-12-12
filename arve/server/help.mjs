// Answers Alo can give without calling an AI tool. How-to questions must never hang.
export function helpReply(text) {
  const q = String(text || '').toLowerCase();
  if (!q.trim()) return null;
  if (/add a video|import|upload|choose a video|how do i (add|import|upload)|where do i put/.test(q)) {
    return 'Press Import video on the home page and choose a file. You can also drop a video into your ARVE videos folder and it will show up on its own. You never type a file path. After it appears, open it, pick an editing style, and render.';
  }
  if (/edit(ing)? style|theme|glass|gta/.test(q)) {
    return 'Open Edit styles from the home page to look through overlays, text, effects and filters. On a video you imported, use the style menu and press Render.';
  }
  if (/learn a (new )?style|instagram|tiktok|youtube short/.test(q)) {
    return 'In the Alo panel, press Learn a new style, paste a reel link, and give it a name. ARVE downloads it and saves it on the Edit styles page.';
  }
  if (/video engine|test key|api key for (higgsfield|kie|gemini|muapi)|gemini omni|google ai pro/.test(q)) {
    return 'Open Settings, choose a video engine, and pick a model. The price per second is on each model. Paste your own key and press Test key. A Google AI Pro plan cannot be connected directly. Its $10 a month of API credit is claimed in AI Studio on a personal Gmail account. Then tell Alo: Generate a video in my-video: your prompt.';
  }
  if (/update/.test(q)) return 'Press Update to latest at the top of the page, or tell your coding tool: update ARVE.';
  if (/home|my videos|library/.test(q)) return 'Home is your library: imported videos on top, finished videos at the bottom. Edit styles is a separate page.';
  return null;
}
