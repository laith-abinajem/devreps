export interface PanelAssets {
  script: string;
  style: string;
  /** The webview's own origin, for the content security policy. */
  source: string;
}

export function panelHtml({ script, style, source }: PanelAssets): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${source}; script-src ${source};">
<link rel="stylesheet" href="${style}">
<title>DevReps</title>
</head>
<body>
<section id="move" hidden>
  <p id="reason" class="muted" role="status"></p>
  <svg id="figure" viewBox="0 0 100 96" aria-hidden="true">
    <path id="prop" class="prop"/><path id="far" class="body far"/><path id="near" class="body"/><circle id="head" class="head" r="7"/>
  </svg>
  <h2 id="name"></h2>
  <p id="length" class="muted"></p>
  <p id="timer" hidden></p>
  <ol id="steps"></ol>
  <div id="offered" class="row">
    <button class="primary" data-send="start">Start</button>
    <button data-send="later">In 10 minutes</button>
    <button data-send="answer" data-outcome="skipped">Skip</button>
  </div>
  <div id="active" hidden>
    <p>How was it?</p>
    <div class="row">
      <button class="primary" data-send="answer" data-outcome="done">Done</button>
      <button data-send="answer" data-outcome="easy">Too easy</button>
      <button data-send="answer" data-outcome="hard">Too hard</button>
      <button data-send="answer" data-outcome="skipped">Skip</button>
    </div>
  </div>
</section>
<section id="idle">
  <p id="paused" hidden>Paused for now.</p>
  <button class="primary" data-send="moveNow">Move now</button>
</section>
<section><h3>Where are you today?</h3><div id="place" class="row"></div></section>
<section><h3>How do you feel?</h3><div id="energy" class="row"></div></section>
<section>
  <h3>Your activity</h3>
  <p><span id="week"></span> <strong id="streak"></strong></p>
  <svg id="graph" role="img" aria-label="Moves per day over the last weeks"></svg>
</section>
<section><h3>Moved today</h3><div id="areas" class="row areas"></div></section>
<section>
  <h3>Anything sore?</h3>
  <p class="muted">DevReps avoids these areas for 7 days. See a doctor about pain that stays.</p>
  <div id="sore" class="row"></div>
</section>
<script src="${script}"></script>
</body>
</html>`;
}
