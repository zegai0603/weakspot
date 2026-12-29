// Shared by the paper page (app.js) and the weak spots, papers and corrections pages (home.js).
'use strict';
// Browser storage names. Drafts live under these, so changing them loses drafts.
const storageKey = id => `weakspot-paper-${id}`;
const FILTER_KEY = 'weakspot-filters';

function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function link(href, className, ...children) {
  const a = el('a', className, ...children);
  a.href = href;
  return a;
}

// "Set · Coding Drill 2 — Heaps" becomes {stage: 'Coding Drill 2', topic: 'Heaps'}. The set only shows in the library.
function paperName(title) {
  const name = title.split(' · ').pop(), [stage, ...topic] = name.split(' — ');
  return topic.length ? {stage, topic: topic.join(' — ')} : {stage: '', topic: name};
}

const paperLink = paper => (paper.corrections ? '/?corrections=' : '/?paper=') + encodeURIComponent(paper.id);

// Notes are written by hand: turn `code`, **bold** and known paper IDs into nodes, never into HTML.
function rich(text, papers = new Map()) {
  const out = document.createDocumentFragment();
  for (const part of text.split(/(`[^`]+`|\*\*.+?\*\*)/)) {
    if (/^\*\*.+\*\*$/.test(part)) out.append(el('strong', '', rich(part.slice(2, -2), papers)));
    else if (/^`.+`$/.test(part)) {
      const paper = papers.get(part.slice(1, -1));
      out.append(paper ? link(paperLink(paper), 'ref', paper.id) : el('code', '', part.slice(1, -1)));
    } else for (const word of part.split(/([a-z][a-z0-9]*(?:-[a-z0-9]+)+)/)) {
      const paper = papers.get(word);
      out.append(paper ? link(paperLink(paper), 'ref', word) : word);
    }
  }
  return out;
}

const looksLikeCode = text => /^(import |from \w+ import|def |class |@|SELECT |WITH )/m.test(text) || /\n {4}\S/.test(text);

// The fewest changes that make the answer right. Lines the grader marked with "# FIX" get the highlighter.
function codeBlock(text) {
  const pre = el('pre', 'marked');
  for (const line of text.trimEnd().split('\n')) pre.append(el('span', line.includes('# FIX') ? 'line fixed' : 'line', line || ' '));
  return pre;
}

const prose = text => el('div', 'prose', ...text.trim().split(/\n+/).map(line => el('p', '', rich(line))));

function correctionBox(kind, fix) {
  const box = el('div', 'correction'), {wrong, fix: right} = fix;
  if (wrong) {
    box.append(el('h3', '', 'What went wrong'));
    if (looksLikeCode(wrong)) box.append(el('pre', '', wrong));
    else if (wrong.startsWith('- ')) box.append(el('ul', '', ...wrong.slice(2).split(/\n+- /).map(item => el('li', '', rich(item)))));
    else box.append(prose(wrong));
  }
  if (right) {
    const marked = right.includes('# FIX');
    box.append(el('h3', '', kind !== 'code' ? 'Corrected working' : marked ? 'Your code, corrected' : 'Corrected code'));
    if (marked) box.append(el('p', 'hint', 'The highlighted lines are what changed.'));
    box.append(kind === 'code' || looksLikeCode(right) ? codeBlock(right) : prose(right));
  }
  return box;
}

const slug = text => text.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const spotId = (track, item) => `${slug(track.name)}-${item.rank}`;

// The weak spots whose evidence names this paper, so a correction leads on to what it says about you.
function spotsFrom(data, paperId) {
  const rows = data.tracks.flatMap(track => track.items.filter(item => item.papers.includes(paperId)).map(item => {
    const row = link('/#' + spotId(track, item), 'fed ' + item.status, el('span', 'bar'), el('span', 'rank', `${track.name} ${item.rank}`), el('span', '', rich(item.name)), el('span', 'status', item.status));
    return el('li', '', row);
  }));
  if (!rows.length) return null;
  return el('section', 'feeds', el('h2', '', rows.length === 1 ? 'The weak spot this went into' : 'The weak spots this went into'), el('ul', 'plain', ...rows));
}

async function get(path) {
  const response = await fetch(path);
  const value = await response.json();
  if (!response.ok) throw Error(value.error || 'Request failed');
  return value;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { // embedded browsers often block the clipboard API but still allow this
    const box = el('textarea', 'offscreen', text), focused = document.activeElement;
    (focused.closest?.('dialog') || document.body).append(box);
    box.select();
    const copied = document.execCommand('copy');
    box.remove();
    focused.focus?.();
    return copied;
  }
}

// Copies a ready-made prompt. If the clipboard is blocked, shows the prompt so it can be selected by hand.
function copyButton(label, prompt, className) {
  const button = el('button', className, label), note = el('span', 'hint');
  note.setAttribute('role', 'status');
  button.type = 'button';
  button.onclick = async () => {
    note.textContent = await copyText(prompt) ? 'Copied! Paste it to Claude.' : `Could not copy it. Select this instead: ${prompt}`;
  };
  return el('div', 'copy', button, note);
}
