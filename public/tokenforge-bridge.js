// Token Forge <-> RinkBox bidirectional theme & token bridge
// Compatible with Token Forge JSON ($version "1.0" + $forge) and Token Forge tokens.css

const TF_COLOR_TO_RB = {
  bg: '--bg',
  surface: '--surface',
  'surface-2': '--surface-subtle',
  fg: '--text',
  muted: '--text-muted',
  border: '--border',
  accent: '--accent',
  'on-accent': '--accent-text',
  'accent-soft': '--accent-soft',
  'accent-ink': '--accent-hover',
  warn: '--dupe-border',
  bad: '--danger',
  ok: '--pc-text'
};

function unwrapToken(node) {
  if (node === null || node === undefined) return '';
  if (typeof node === 'object' && '$value' in node) return String(node.$value ?? '').trim();
  return String(node).trim();
}

function inferStyleSystemFromTokenForge(data) {
  const f = data.$forge || {};
  const shadow = unwrapToken(data.shadow?.card || f.shadow || '').toLowerCase();
  const card = unwrapToken(data.components?.card || f.card || '').toLowerCase();
  const pattern = String(f.pattern || '').toLowerCase();
  const glass = Number(f.o?.glass || 0);
  const bw = Number(f.bw || 1);
  const fd = String(f.fd || unwrapToken(data.font?.display) || '').toLowerCase();

  if (glass > 0 || card === 'elevated' && shadow.includes('28px')) return 'glass';
  if (bw >= 2 || f.shadow === 'hard' || shadow.includes('4px 4px 0')) return 'brutalist';
  if (pattern === 'lines' || pattern === 'grid' || fd.includes('mono') || fd.includes('vt323')) return 'terminal';
  if (pattern === 'diagonal' || fd.includes('fraunces') || fd.includes('serif') || fd.includes('caveat')) return 'vintage';
  return 'ledger';
}

export function isTokenForgeJson(obj) {
  if (!obj || typeof obj !== 'object') return false;
  return Boolean(
    obj.$forge ||
    (obj.color && typeof obj.color === 'object' && (obj.color.bg?.$value || obj.color.accent?.$value)) ||
    String(obj.$description || '').toLowerCase().includes('token forge')
  );
}

export function parseTokenForgeJson(data) {
  const customColors = {};
  const customTokens = {};

  if (data.color && typeof data.color === 'object') {
    for (const [tfKey, rbVar] of Object.entries(TF_COLOR_TO_RB)) {
      const val = unwrapToken(data.color[tfKey]);
      if (val) {
        customColors[rbVar] = val;
        if (tfKey === 'border') customColors['--border-strong'] = val;
      }
    }
  }

  // Typography tokens
  const fontDisplay = unwrapToken(data.font?.display);
  const fontBody = unwrapToken(data.font?.body);
  const fontMono = unwrapToken(data.font?.mono);
  if (fontDisplay) customTokens['--font-display'] = fontDisplay;
  if (fontBody) customTokens['--font-body'] = fontBody;
  if (fontMono) customTokens['--font-mono'] = fontMono;

  // Shape & shadow tokens
  const rCard = unwrapToken(data.radius?.card);
  const rBtn = unwrapToken(data.radius?.button || data.radius?.input);
  const shCard = unwrapToken(data.shadow?.card);
  if (rCard) customTokens['--radius'] = rCard;
  if (rBtn) customTokens['--radius-sm'] = rBtn;
  if (shCard) customTokens['--shadow'] = shCard;

  const colorMode = data.mode === 'dark' || data.mode === 'light' ? data.mode : data.$forge?.mode || null;
  const styleSystem = inferStyleSystemFromTokenForge(data);

  return {
    source: 'token-forge-json',
    colorMode,
    styleSystem,
    customColors,
    customTokens,
    forgeState: data.$forge || null
  };
}

export function parseTokenForgeCss(cssText) {
  const text = String(cssText || '');
  const vars = {};
  const varRe = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m;
  while ((m = varRe.exec(text)) !== null) {
    vars[m[1].toLowerCase()] = m[2].trim();
  }

  const customColors = {};
  const customTokens = {};

  for (const [tfKey, rbVar] of Object.entries(TF_COLOR_TO_RB)) {
    const val = vars[`--color-${tfKey}`];
    if (val) {
      customColors[rbVar] = val;
      if (tfKey === 'border') customColors['--border-strong'] = val;
    }
  }

  if (vars['--font-display']) customTokens['--font-display'] = vars['--font-display'];
  if (vars['--font-body'] || vars['--font-sans']) customTokens['--font-body'] = vars['--font-body'] || vars['--font-sans'];
  if (vars['--font-mono']) customTokens['--font-mono'] = vars['--font-mono'];
  if (vars['--radius-card']) customTokens['--radius'] = vars['--radius-card'];
  if (vars['--radius-button'] || vars['--radius-input']) {
    customTokens['--radius-sm'] = vars['--radius-button'] || vars['--radius-input'];
  }
  if (vars['--shadow-card']) customTokens['--shadow'] = vars['--shadow-card'];

  const modeMatch = text.match(/color-scheme\s*:\s*(dark|light)\b/i);
  const colorMode = modeMatch ? modeMatch[1].toLowerCase() : null;

  let styleSystem = 'ledger';
  const blurPx = Number.parseFloat(vars['--card-blur'] || '0');
  const pattern = (vars['--texture-pattern'] || '').toLowerCase();
  const sh = (vars['--shadow-card'] || '').toLowerCase();
  const bw = Number.parseFloat(vars['--border-card'] || '1');
  if (blurPx > 0) styleSystem = 'glass';
  else if (bw >= 2 || sh.includes('4px 4px 0')) styleSystem = 'brutalist';
  else if (pattern === 'lines' || pattern === 'grid') styleSystem = 'terminal';
  else if (pattern === 'diagonal') styleSystem = 'vintage';

  return {
    source: 'token-forge-css',
    colorMode,
    styleSystem,
    customColors,
    customTokens,
    foundCount: Object.keys(customColors).length + Object.keys(customTokens).length
  };
}

export function exportToTokenForgeJson({ colors, styleSystem = 'ledger', colorMode = 'light', radiusCard = '10px', radiusBtn = '6px', shadowCard = 'none', fontDisplay = 'system-ui, sans-serif', fontBody = 'system-ui, sans-serif', fontMono = 'ui-monospace, monospace' }) {
  const L = (t, v) => ({ $type: t, $value: v });
  const mode = colorMode === 'dark' ? 'dark' : 'light';
  const radiusNum = Number.parseInt(radiusCard, 10);
  const bw = styleSystem === 'brutalist' ? 3 : styleSystem === 'vintage' ? 2 : 1;
  const tfShadow =
    styleSystem === 'brutalist'
      ? 'hard'
      : styleSystem === 'glass'
        ? 'glow'
        : styleSystem === 'terminal'
          ? 'none'
          : 'soft';

  const tfColor = {
    bg: L('color', colors['--bg'] || '#f4f6f9'),
    surface: L('color', colors['--surface'] || '#ffffff'),
    'surface-2': L('color', colors['--surface-subtle'] || '#f8fafc'),
    fg: L('color', colors['--text'] || '#0f172a'),
    muted: L('color', colors['--text-muted'] || '#475569'),
    border: L('color', colors['--border-strong'] || colors['--border'] || '#94a3b8'),
    accent: L('color', colors['--accent'] || '#1552b8'),
    'on-accent': L('color', colors['--accent-text'] || '#ffffff'),
    'accent-soft': L('color', colors['--accent-soft'] || '#e6effe'),
    'accent-ink': L('color', colors['--accent-hover'] || colors['--accent'] || '#104096'),
    'accent-2': L('color', colors['--dupe-border'] || '#d97706'),
    ok: L('color', colors['--pc-text'] || '#166534'),
    warn: L('color', colors['--dupe-border'] || '#d97706'),
    bad: L('color', colors['--danger'] || '#b91c1c')
  };

  return {
    $version: '1.0',
    $description: 'Made in Token Forge (exported from RinkBox)',
    mode,
    color: tfColor,
    font: {
      display: L('fontFamily', fontDisplay),
      body: L('fontFamily', fontBody),
      mono: L('fontFamily', fontMono)
    },
    radius: {
      card: L('dimension', radiusCard),
      button: L('dimension', radiusBtn),
      input: L('dimension', radiusBtn),
      chip: L('dimension', styleSystem === 'terminal' || styleSystem === 'brutalist' ? '2px' : '999px')
    },
    shadow: {
      card: L('shadow', shadowCard),
      button: L('shadow', shadowCard)
    },
    components: {
      button: L('string', styleSystem === 'terminal' ? 'outline' : 'filled'),
      card: L('string', styleSystem === 'glass' ? 'elevated' : 'outline'),
      chip: L('string', styleSystem === 'brutalist' ? 'solid' : 'soft')
    },
    $forge: {
      mode,
      radius: Number.isFinite(radiusNum) ? radiusNum : 10,
      bw,
      shadow: tfShadow,
      pattern:
        styleSystem === 'terminal'
          ? 'grid'
          : styleSystem === 'glass'
            ? 'dots'
            : styleSystem === 'vintage'
              ? 'diagonal'
              : 'none',
      o: {
        bg: tfColor.bg.$value,
        surface: tfColor.surface.$value,
        surface2: tfColor['surface-2'].$value,
        fg: tfColor.fg.$value,
        muted: tfColor.muted.$value,
        border: tfColor.border.$value,
        accent: tfColor.accent.$value,
        onAccent: tfColor['on-accent'].$value,
        accentSoft: tfColor['accent-soft'].$value,
        accentInk: tfColor['accent-ink'].$value,
        warn: tfColor.warn.$value,
        bad: tfColor.bad.$value,
        ok: tfColor.ok.$value,
        ...(styleSystem === 'glass' ? { glass: 12, cardA: 78 } : {})
      }
    }
  };
}
