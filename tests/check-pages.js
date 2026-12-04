/* Static page integration checks. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let failures = 0;

function scriptsOf(htmlFile) {
  const html = fs.readFileSync(path.join(ROOT, htmlFile), 'utf8');
  const dir = path.posix.dirname(htmlFile);
  return [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => path.posix.normalize(path.posix.join(dir, m[1])));
}

function definedNames(files) {
  const defs = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/KE\.([A-Za-z_$][\w$]*)\s*=/g)) defs.add(m[1]);
  }
  return defs;
}

function usedNames(pageScript) {
  const src = fs.readFileSync(path.join(ROOT, pageScript), 'utf8');
  const used = new Set();
  for (const m of src.matchAll(/KE\.([A-Za-z_$][\w$]*)/g)) used.add(m[1]);
  return used;
}

for (const html of ['src/popup/popup.html', 'src/popup/focus.html', 'src/options/options.html']) {
  const files = scriptsOf(html);
  for (const f of files) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures++;
      console.log('FAILED missing script: ' + html + ' -> ' + f);
    }
  }
  const pageScript = files[files.length - 1];
  const libs = files.slice(0, -1);
  const defs = definedNames(libs);
  const missing = [...usedNames(pageScript)].filter((n) => !defs.has(n));
  if (missing.length) {
    failures++;
    console.log('FAILED ' + html + ' uses KE.* without definition in libs: ' + missing.map((n) => 'KE.' + n).join(', '));
  } else {
    console.log('ok   ' + html + ' (' + files.length + ' scripts, ' + usedNames(pageScript).size + ' usos cobertos)');
  }
}
{
  const localeRoot = path.join(ROOT, '_locales');
  for (const locale of fs.readdirSync(localeRoot)) {
    const localeFile = path.join(localeRoot, locale, 'messages.json');
    if (!fs.existsSync(localeFile)) continue;
    let messages;
    try {
      messages = JSON.parse(fs.readFileSync(localeFile, 'utf8'));
    } catch (e) {
      failures++;
      console.log('FAILED invalid locale messages: ' + localeFile);
      continue;
    }
    for (const [key, entry] of Object.entries(messages)) {
      const used = [...String(entry.message || '').matchAll(/\$([A-Za-z0-9_]+)\$/g)]
        .map((match) => match[1].toLowerCase());
      const placeholders = entry.placeholders || {};
      const missing = [...new Set(used)].filter((name) =>
        !placeholders[name] || typeof placeholders[name].content !== 'string');
      if (missing.length) {
        failures++;
        console.log('FAILED ' + localeFile + ' ' + key +
          ' uses undefined placeholders: ' + missing.join(', '));
      }
    }
  }
  if (!failures) console.log('ok   locale message placeholders are declared');
}
{
  const contentFiles = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest/chrome.json'), 'utf8')).content_scripts[0].js;
  for (const f of contentFiles) {
    if (!fs.existsSync(path.join(ROOT, f))) {
      failures++;
      console.log('FALHOU script inexistente no content bundle: ' + f);
    }
  }
  const defs = definedNames(contentFiles);
  for (const entry of ['src/content/quicktimer.js', 'src/content/sitegroup.js']) {
    const missing = [...usedNames(entry)].filter((n) => !defs.has(n));
    if (missing.length) {
      failures++;
      console.log('FAILED ' + entry + ' uses KE.* without definition in page bundle: ' + missing.map((n) => 'KE.' + n).join(', '));
    } else {
      console.log('ok   ' + entry + ' (' + usedNames(entry).size + ' usos cobertos pelo bundle)');
    }
  }
}
{
  const variants = ['manifest/chrome.json', 'manifest/firefox.json'];
  const loaded = {};
  for (const f of variants) {
    try {
      loaded[f] = JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
    } catch (e) {
      failures++;
      console.log('FALHOU manifest inválido: ' + f);
    }
  }
  if (loaded[variants[0]] && loaded[variants[1]]) {
    const [c, f] = [loaded[variants[0]], loaded[variants[1]]];
    const strip = (m) => {
      const copy = JSON.parse(JSON.stringify(m));
      delete copy.background;
      // `cookies` is Firefox-only (container support); every other
      // permission must match across variants.
      if (Array.isArray(copy.permissions)) copy.permissions = copy.permissions.filter((p) => p !== 'cookies');
      if (copy.browser_specific_settings && copy.browser_specific_settings.gecko) {
        delete copy.browser_specific_settings.gecko.strict_min_version;
        delete copy.browser_specific_settings.gecko.data_collection_permissions;
      }
      return copy;
    };
    if (c.version !== f.version) {
      failures++;
      console.log('FAILED divergent versions: chrome=' + c.version + ' firefox=' + f.version);
    }
    if (JSON.stringify(strip(c)) !== JSON.stringify(strip(f))) {
      failures++;
      console.log('FAILED variants diverge beyond background/gecko-min/cookies-firefox');
    }
    if (!Array.isArray(f.permissions) || f.permissions.indexOf('cookies') < 0) {
      failures++;
      console.log('FAILED firefox missing cookies permission (container support)');
    }
    if (Array.isArray(c.permissions) && c.permissions.indexOf('cookies') >= 0) {
      failures++;
      console.log('FAILED chrome has cookies permission (only Firefox uses containers)');
    }
    const contentScripts = (c.content_scripts && c.content_scripts[0] && c.content_scripts[0].js) || [];
    if (contentScripts.indexOf('src/content/sitegroup.js') < 0 ||
        contentScripts.indexOf('src/content/sitegroup.js') > contentScripts.indexOf('src/content/quicktimer.js')) {
      failures++;
      console.log('FALHOU sitegroup.js ausente ou fora de ordem antes de quicktimer.js');
    }
    if (!c.background && !f.background) {
      console.log('ok   sem background worker nas variantes');
    } else {
      failures++;
      console.log('FALHOU background worker ainda declarado em alguma variante');
    }
    const dcp = f.browser_specific_settings && f.browser_specific_settings.gecko &&
      f.browser_specific_settings.gecko.data_collection_permissions;
    if (!dcp || JSON.stringify(dcp.required) !== JSON.stringify(['none'])) {
      failures++;
      console.log('FALHOU firefox sem data_collection_permissions.required=["none"] (exigido pelo validador AMO)');
    }
    for (const [label, manifest] of [['chrome', c], ['firefox', f]]) {
      for (const group of manifest.web_accessible_resources || []) {
        for (const pattern of group.matches || []) {
          // Chrome emits "Invalid match pattern" unless WAR matches are origin-only (path exactly /*).
          if (!/^[a-z*]+:\/\/[^/]+\/\*$/.test(pattern)) {
            failures++;
            console.log('FAILED ' + label + ' web_accessible_resources match is not origin-only: ' + pattern);
          }
        }
        for (const resource of group.resources || []) {
          if (resource.includes('*') || !fs.existsSync(path.join(ROOT, resource))) {
            failures++;
            console.log('FAILED ' + label + ' web_accessible resource missing (build-zip only packs explicit files): ' + resource);
          }
        }
      }
    }
    if (!failures) console.log('ok   variantes chrome/firefox consistentes (v' + c.version + ')');
  }
}

console.log(failures === 0 ? 'CHECK-PAGES OK' : failures + ' FALHA(S)');
process.exit(failures === 0 ? 0 : 1);
