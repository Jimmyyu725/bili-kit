import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(await readFile(resolve(projectRoot, "manifest.json"), "utf8"));

assert.equal(manifest.name, "Bili Kit");
assert.equal(manifest.action.default_title, "打开 Bili Kit");
const packageInfo = JSON.parse(await readFile(resolve(projectRoot, "package.json"), "utf8"));
assert.equal(packageInfo.name, "bili-kit");
assert.match(manifest.description, /首页推荐回溯/);
assert.match(manifest.description, /YouTube/);
assert.equal(manifest.manifest_version, 3);
// light-dark() in the panel styles needs Chrome 123.
assert.equal(manifest.minimum_chrome_version, "123");
assert.deepEqual(manifest.permissions.sort(), ["clipboardWrite", "sidePanel", "storage", "webNavigation"]);
assert.ok(!manifest.host_permissions.includes("<all_urls>"));
assert.ok(!manifest.host_permissions.includes("https://translation.googleapis.com/*"));
assert.ok(manifest.host_permissions.includes("https://api.openai.com/*"));
assert.deepEqual(manifest.options_ui, { page: "src/options.html", open_in_tab: true });
assert.deepEqual(Object.keys(manifest.icons), ["16", "32", "48", "128"]);
assert.deepEqual(manifest.action.default_icon, {
  "16": "assets/icons/icon-16.png",
  "32": "assets/icons/icon-32.png"
});

const bilibiliMain = manifest.content_scripts.find((script) =>
  script.js?.includes("src/bilibili-main.js")
);
assert.equal(bilibiliMain?.world, "MAIN");
assert.deepEqual(bilibiliMain?.js, ["src/bilibili-main.js"]);
const youtubeMain = manifest.content_scripts.find((script) =>
  script.js?.includes("src/youtube-main.js")
);
assert.equal(youtubeMain?.world, "MAIN");
assert.deepEqual(youtubeMain?.js, ["src/youtube-parsers.js", "src/youtube-main.js"]);

// Chrome injects a file once per page even when two entries ask for it in
// different worlds, so the second world never sees it. Each file gets one entry.
const contentScriptFiles = manifest.content_scripts.flatMap((script) => script.js || []);
assert.deepEqual(
  contentScriptFiles.filter((file, index) => contentScriptFiles.indexOf(file) !== index),
  [],
  "a content script file is listed in more than one content_scripts entry"
);
assert.ok(manifest.web_accessible_resources.some((entry) =>
  entry.resources.includes("src/sidepanel.html")
  && entry.resources.includes("src/sidepanel.css")
  && entry.matches.includes("https://*.youtube.com/*")
  && entry.matches.includes("https://*.bilibili.com/*")
));

const isolatedContent = manifest.content_scripts.find((script) =>
  script.js?.includes("src/content.js")
);
assert.deepEqual(isolatedContent?.js, [
  "src/parsers.js",
  "src/comment-traffic.js",
  "src/bilibili-comments.js",
  "src/bilibili-comment-loader.js",
  "src/comment-copy-controller.js",
  "src/transcribe-core.js",
  "src/bilibili-transcriber.js",
  "src/sidepanel.js",
  "src/content.js"
]);

const contentSource = await readFile(resolve(projectRoot, "src/content.js"), "utf8");
assert.match(contentSource, /attachShadow\(\{ mode: "open" \}\)/);
assert.doesNotMatch(contentSource, /createElement\("iframe"\)/);
assert.match(contentSource, /embeddedPanel\?\.setState\(latestState\)/);
assert.match(contentSource, /embeddedPanel\?\.setPlayback\(latestPlaybackMs\)/);
assert.match(contentSource, /function mountYouTubePanel\(\)/);
assert.match(contentSource, /ytd-watch-flexy #secondary-inner/);
assert.match(contentSource, /document\.body\.append\(embedRoot\)/);
assert.doesNotMatch(contentSource, /danmakuBox\.before\(|sidebar\.prepend\(/);
assert.match(contentSource, /const danmakuContainer = danmakuBox\.parentElement/);
assert.match(contentSource, /paddedBilibiliContainer = danmakuContainer/);
assert.match(contentSource, /placeEmbedRoot\(danmakuContainer, height\)/);
assert.doesNotMatch(contentSource, /document\.querySelector\("\.video-pod"\)/);
// Collapsed = header (48) + footer (49) + the panel's own border (2).
assert.match(contentSource, /const COLLAPSED_PANEL_HEIGHT = 99/);
assert.equal(contentSource.match(/embeddedPanelCollapsed\s*\? COLLAPSED_PANEL_HEIGHT/g)?.length, 2);
assert.match(contentSource, /function scheduleBilibiliRetry\(pageKey\)/);
assert.match(contentSource, /bilibiliRetryDelay \* 1\.6/);
assert.match(contentSource, /BILIBILI_MAX_RETRY_DELAY = 10_000/);
assert.match(contentSource, /loadBilibili\(true, true\)/);
assert.match(contentSource, /if \(bilibiliSilentRetry\) return;/);
assert.match(contentSource, /tracks\.length\) resetBilibiliRetry\(identity\.pageKey\)/);
assert.match(contentSource, /navigator\.clipboard\.writeText/);
assert.match(contentSource, /CaptionLiteCommentCopy/);
assert.match(contentSource, /CaptionLiteBilibiliCommentLoader\.loadAllComments/);
assert.match(contentSource, /loadComments: \(pageKey, \{ signal, onSnapshot, onRetry, onTraffic \}\)/);
assert.match(contentSource, /limitReached: Boolean\(state\?\.limitReached\)/);
assert.match(contentSource, /commentCopyController\.startLoading\(\)/);
assert.match(contentSource, /BILIBILI_NAVIGATION/);
const bilibiliNavigationHandler = contentSource.slice(
  contentSource.indexOf('message?.type === "BILIBILI_NAVIGATION"'),
  contentSource.indexOf('message?.type === "SEEK"')
);
assert.match(bilibiliNavigationHandler, /commentCopyController\.restartLoading\(\)/);
assert.match(bilibiliNavigationHandler, /sendResponse\(\{ success: true \}\)/);
assert.match(
  contentSource,
  /if \(!identity\) \{[\s\S]{0,180}currentBilibiliPageKey = "";[\s\S]{0,180}commentCopyController\.invalidate\(\)/
);
assert.doesNotMatch(contentSource, /FETCH_BILIBILI_COMMENTS/);

// AI transcription: the content script drives it, the service worker holds the key.
assert.match(contentSource, /CaptionLiteBilibiliTranscriber\.transcribe\(\{/);
assert.match(contentSource, /cache: aiChunkCache/);
assert.match(contentSource, /label: "AI 转写", captions: aiState\.captions/);
assert.match(contentSource, /message\?\.type === "START_AI_TRANSCRIBE"\) \{\s*startAiTranscription\(\);/);
assert.match(contentSource, /message\?\.type === "CANCEL_AI_TRANSCRIBE"\) \{\s*cancelAiTranscription\(\);/);
assert.match(contentSource, /if \(pageChanged\) restoreAiTranscript\(identity\.pageKey\);/);
assert.match(contentSource, /saveAiTranscript\(pageKey, result\.captions\)/);
assert.match(contentSource, /const AI_TRANSCRIPT_LIMIT = 40/);
assert.match(contentSource, /embeddedPanel\?\.setTheme\(/);
const transcriberSource = await readFile(resolve(projectRoot, "src/bilibili-transcriber.js"), "utf8");
for (const source of [contentSource, transcriberSource]) {
  assert.doesNotMatch(source, /api\.openai\.com|Authorization/);
}
assert.match(transcriberSource, /type: "AI_TRANSCRIBE_CHUNK"/);
assert.doesNotMatch(contentSource, /BILIBILI_COMMENTS_RESULT/);
assert.match(
  contentSource,
  /COPY_BILIBILI_COMMENTS[\s\S]*commentCopyController\.copyCurrent\(\)\.catch[\s\S]*sendResponse\(\{ success: true \}\)/
);
assert.doesNotMatch(
  contentSource,
  /commentCopyController\.copyCurrent\(\)[\s\S]{0,120}\.then\([\s\S]{0,120}sendResponse/
);

const panelSource = await readFile(resolve(projectRoot, "src/sidepanel.js"), "utf8");
assert.match(panelSource, /setPlayback\(currentMs\)/);
assert.match(panelSource, /captionList\.scrollTo\(/);
assert.match(panelSource, /const wheelTarget = embedded && root\.host/);
assert.match(panelSource, /if \(!embedded \|\| \(response\?\.state && !stateSetByHost\)\)/);
assert.match(panelSource, /atBottom && event\.deltaY > 0/);
assert.doesNotMatch(panelSource, /elements\.autoScroll/);
// The list follows playback until the user scrolls, and only resumes when asked.
assert.match(panelSource, /let following = true/);
assert.match(panelSource, /function stopFollowing\(\) \{\s*if \(!following\) return;\s*following = false;/);
assert.match(
  panelSource,
  /elements\.followButton\.addEventListener\("click", \(\) => \{\s*following = true;\s*highlightCurrentCaption\(true\);/
);
assert.doesNotMatch(panelSource, /autoScrollResumeTimer|, 3000\)/);
assert.match(panelSource, /root\.addEventListener\(type, stopKeys\)/);
// Only text entry swallows keys; a clicked button gives the keyboard back to the player.
assert.match(panelSource, /matches\?\.\("input, select, textarea"\)\) event\.stopPropagation\(\)/);
assert.match(panelSource, /if \(event\.detail > 0\) event\.target\.closest\?\.\("button"\)\?\.blur\(\);/);
assert.match(panelSource, /`复制评论 \$\{commentCopyState\.count\}/);
assert.match(panelSource, /elements\.captionList\.scrollTop = scrollTop;/);
assert.doesNotMatch(panelSource, /innerHTML/);
assert.match(panelSource, /actionType: "START_AI_TRANSCRIBE"/);
assert.match(panelSource, /actionType: "CANCEL_AI_TRANSCRIBE"/);
assert.match(panelSource, /actionType: "OPEN_OPTIONS"/);
assert.match(panelSource, /const AI_PRICE_PER_MINUTE = 0\.0045/);
assert.match(panelSource, /onCollapsedChange\?\.\(collapsed\)/);
assert.match(panelSource, /aria-expanded/);
assert.match(panelSource, /\[\$\{formatClock\(caption\.startMs\)\}\] \$\{caption\.text\}/);
assert.match(panelSource, /COPY_BILIBILI_COMMENTS/);
assert.match(panelSource, /setCommentCopyState/);
assert.match(panelSource, /`复制当前 \$\{commentCopyState\.count\} 条`/);
assert.match(panelSource, /`复制全部 \$\{commentCopyState\.count\} 条`/);
assert.match(panelSource, /`复制 \$\{commentCopyState\.count\} 条（上限）`/);
assert.match(panelSource, /limitReached: Boolean\(value\.limitReached\)/);
assert.match(
  panelSource,
  /function normalizeCommentCopyState\(state = \{\}\) \{\s*const value = state && typeof state === "object" \? state : \{\};[\s\S]*?status: value\.status \|\| "idle",[\s\S]*?count: Math\.max\(0, Number\(value\.count\) \|\| 0\),[\s\S]*?message: String\(value\.message \|\| ""\),[\s\S]*?canCopy: Boolean\(value\.canCopy\),[\s\S]*?canRetry: Boolean\(value\.canRetry\),[\s\S]*?complete: Boolean\(value\.complete\),[\s\S]*?limitReached: Boolean\(value\.limitReached\)/
);
assert.match(panelSource, /"正在加载评论…"/);
assert.match(panelSource, /activeTabId == null \|\| !commentCopyState\.canCopy/);
const commentCopyButtonLabel = panelSource.slice(
  panelSource.indexOf("function getCommentCopyButtonLabel"),
  panelSource.indexOf("function normalizeCommentCopyState")
);
assert.ok(
  commentCopyButtonLabel.indexOf("commentCopyState.limitReached")
    < commentCopyButtonLabel.indexOf("commentCopyState.complete"),
  "limitReached must take precedence over complete when rendering the copy button"
);
assert.match(
  panelSource,
  /if \(!response\?\.success\) \{\s*setCommentCopyState\(\{\s*\.\.\.commentCopyState,\s*status: "error",\s*message: response\?\.error \|\| "无法开始读取评论。"/
);
assert.doesNotMatch(panelSource, /setCommentCopyState\(\{ status: "loading", count: 0/);
assert.doesNotMatch(panelSource, /TRANSLATE_CAPTIONS|Google 翻译/);

const panelMarkup = await readFile(resolve(projectRoot, "src/sidepanel.html"), "utf8");
assert.match(panelMarkup, /<title>Bili Kit<\/title>/);
assert.doesNotMatch(contentSource, /Caption Lite/);
assert.doesNotMatch(panelSource, /Caption Lite/);
assert.match(panelMarkup, /id="copy-comments-button"[^>]*hidden disabled>/);
for (const id of ["follow-button", "empty-action", "banner-action", "font-button", "settings-button", "toast"]) {
  assert.match(panelMarkup, new RegExp(`id="${id}"`));
}
assert.doesNotMatch(panelMarkup, /translate-row|Google 翻译/);
assert.doesNotMatch(panelMarkup, /auto-scroll|自动跟随/);
assert.match(panelMarkup, /<h1>字幕<\/h1>/);
assert.match(panelMarkup, /复制字幕（含时间戳）/);
assert.match(panelMarkup, /id="collapse-button"/);
assert.match(panelMarkup, /id="copy-comments-button"/);
assert.match(panelMarkup, /id="comment-traffic"/);
assert.match(panelMarkup, /src="comment-traffic.js"/);
assert.match(contentSource, /onTraffic/);

const panelStyles = await readFile(resolve(projectRoot, "src/sidepanel.css"), "utf8");
assert.match(panelStyles, /--caption-size: 16px/);
assert.match(panelStyles, /\.caption-row \.text \{\s*font-size: var\(--caption-size\);/);
assert.match(panelStyles, /box-shadow: inset 2px 0 var\(--accent\)/);
assert.match(panelStyles, /\.caption-lite-app\.embedded\.collapsed \.body/);
assert.match(panelStyles, /\.caption-lite-app\[data-theme="dark"\] \{ color-scheme: dark; \}/);
assert.match(panelStyles, /prefers-reduced-motion: reduce/);
// The language select shrinks instead of sliding under the buttons beside it.
assert.match(panelStyles, /\.select-wrap \{[^}]*flex: 0 1 auto;[^}]*min-width: 0;/s);
assert.match(panelStyles, /\nselect \{[^}]*width: 100%;[^}]*max-width: 132px;/s);
assert.doesNotMatch(panelStyles, /\.caption-lite-app\.embedded\.collapsed \.footer/);

const serviceWorkerSource = await readFile(resolve(projectRoot, "src/service-worker.js"), "utf8");
assert.doesNotMatch(serviceWorkerSource, /TRANSLATE_CAPTIONS|translation\.googleapis\.com|private-config/);
assert.match(serviceWorkerSource, /COPY_BILIBILI_COMMENTS/);
assert.match(serviceWorkerSource, /const TRANSCRIBE_MODEL = "gpt-transcribe"/);
assert.match(
  serviceWorkerSource,
  /message\?\.type === "AI_TRANSCRIBE_CHUNK" && sender\.tab\?\.id != null && isBilibiliSender\(sender\)/
);
assert.match(serviceWorkerSource, /message\?\.type === "START_AI_TRANSCRIBE"\s*\|\| message\?\.type === "CANCEL_AI_TRANSCRIBE"/);
assert.match(serviceWorkerSource, /chrome\.runtime\.openOptionsPage\(\)/);
assert.match(serviceWorkerSource, /COMMENTS_COPY_STATE/);
assert.match(serviceWorkerSource, /chrome\.webNavigation\.onHistoryStateUpdated/);
assert.match(serviceWorkerSource, /chrome\.webNavigation\.onCommitted/);
assert.match(serviceWorkerSource, /BILIBILI_NAVIGATION/);
const tabUpdatedHandler = serviceWorkerSource.slice(
  serviceWorkerSource.indexOf("chrome.tabs.onUpdated.addListener"),
  serviceWorkerSource.indexOf("chrome.tabs.onRemoved.addListener")
);
assert.ok(
  tabUpdatedHandler.indexOf("chrome.storage.session.remove")
    < tabUpdatedHandler.indexOf("chrome.tabs.sendMessage"),
  "tab URL updates must clear stale state before asking the content script to republish"
);
assert.ok(
  tabUpdatedHandler.indexOf("ACTIVE_TAB_STATE")
    < tabUpdatedHandler.indexOf("chrome.tabs.sendMessage"),
  "the final navigation notification must not be overwritten by a stale null broadcast"
);
assert.doesNotMatch(serviceWorkerSource, /FETCH_BILIBILI_COMMENTS/);
assert.doesNotMatch(serviceWorkerSource, /CaptionLiteBilibiliCommentLoader/);
assert.doesNotMatch(serviceWorkerSource, /CaptionLiteCommentJobs/);
assert.doesNotMatch(serviceWorkerSource, /chrome\.scripting\.executeScript/);

const bilibiliSource = await readFile(resolve(projectRoot, "src/bilibili-main.js"), "utf8");
assert.match(bilibiliSource, /LOAD_BILIBILI"\) load\(true\)/);
assert.match(bilibiliSource, /setInterval\(\(\) => load\(false\), 500\)/);
assert.doesNotMatch(bilibiliSource, /BILIBILI_COMMENTS_(?:PROGRESS|RESULT)/);
assert.doesNotMatch(bilibiliSource, /CaptionLiteBilibiliCommentLoader/);
assert.doesNotMatch(bilibiliSource, /\/x\/v2\/reply\//);

const youtubeSource = await readFile(resolve(projectRoot, "src/youtube-main.js"), "utf8");
assert.match(youtubeSource, /getPlayerResponse\(\)/);
assert.match(youtubeSource, /url\.searchParams\.set\("fmt", "json3"\)/);
assert.match(youtubeSource, /event\.data\?\.type === "LOAD_YOUTUBE"/);
assert.match(youtubeSource, /YOUTUBE_CHAPTERS/);
assert.match(youtubeSource, /\/youtubei\/v1\/next/);
assert.match(youtubeSource, /setInterval\(\(\) => loadCaptionTracks\(false\), 750\)/);

const referencedFiles = [
  manifest.background.service_worker,
  manifest.side_panel.default_path,
  manifest.options_ui.page,
  "src/options.css",
  "src/options.js",
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((script) => script.js || [])
];

for (const file of new Set(referencedFiles)) {
  await access(resolve(projectRoot, file));
}

console.log("Manifest checks passed.");
