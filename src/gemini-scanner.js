// Gemini 4 Photo-to-Card Scanner (zero external dependencies, pure Node 22 fetch)

const DEFAULT_MODEL = 'gemini-4-hydrogen';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const CARD_SCAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    season: {
      type: 'STRING',
      description: 'Hockey season in YYYY-YY format (e.g., "2023-24", "2024-25"). Empty string if unknown.'
    },
    set_name: {
      type: 'STRING',
      description: 'Card set/release name (e.g., "Upper Deck Series 2", "O-Pee-Chee Platinum", "SP Authentic", "Upper Deck Allure").'
    },
    subset: {
      type: 'STRING',
      description: 'Subset or insert name if applicable (e.g., "Young Guns", "Future Watch", "Marquee Rookies", "Dazzlers", "Base").'
    },
    card_number: {
      type: 'STRING',
      description: 'Card number without leading # (e.g., "462", "YG-201", "FW-15"). Empty string if not visible.'
    },
    player: {
      type: 'STRING',
      description: 'Player full name(s). For multi-player cards, separate with " / " (e.g., "Connor Zary / Dustin Wolf").'
    },
    team: {
      type: 'STRING',
      description: '3-letter NHL team code (e.g., "CGY", "EDM", "TOR", "MTL", "CHI"). Separate multi-team with " / ".'
    },
    variant: {
      type: 'STRING',
      description: 'Parallel or variant name (e.g., "Base", "Young Guns", "Outburst Silver", "Red Prism", "Clear Cut", "Gold", "Printing Plate").'
    },
    serial_number: {
      type: 'STRING',
      description: 'Serial numbering if visible (e.g., "42/99", "1/1", "125/299"). Empty string if unnumbered.'
    },
    material: {
      type: 'STRING',
      description: 'Card stock material: "Standard", "Chrome", "Acetate", "Canvas", "Foil / Metal", "Relic / Patch", "Soft / Vintage", or "Printing Plate".'
    },
    finish: {
      type: 'STRING',
      description: 'Surface finish if notable (e.g., "Refractor", "Speckled", "Rainbow", "Matte", "Glossy", "Clear Cut").'
    },
    thickness_pt: {
      type: 'INTEGER',
      description: 'Estimated card thickness in points: 35, 55, 75, 100, 130, or 180.'
    },
    is_rookie: {
      type: 'BOOLEAN',
      description: 'True if rookie card (Young Guns, Future Watch, Marquee Rookies, RC logo, etc.).'
    },
    is_auto: {
      type: 'BOOLEAN',
      description: 'True if autographed.'
    },
    is_mem: {
      type: 'BOOLEAN',
      description: 'True if memorabilia / jersey / patch / relic card.'
    },
    is_plate: {
      type: 'BOOLEAN',
      description: 'True if 1/1 Printing Plate.'
    },
    plate_color: {
      type: 'STRING',
      description: 'If printing plate, one of "Cyan", "Magenta", "Yellow", "Black", else "".'
    },
    patch_type: {
      type: 'STRING',
      description: 'If memorabilia card, describe patch/swatch (e.g., "Single Color Jersey", "2-Color Patch", "3-Color Patch", "Fight Strap", "NHL Shield").'
    },
    sig_variation: {
      type: 'STRING',
      description: 'If autographed, note ink or style (e.g., "Blue On-Card", "Sticker Auto", "Red Ink", "Inscription").'
    },
    flaws: {
      type: 'ARRAY',
      items: { type: 'STRING' },
      description: 'Visible condition flaws if any (e.g., "Soft Corner", "Edge Chipping", "Surface Scratch", "Off-Center", "Print Line"). Empty array if clean.'
    },
    notes: {
      type: 'STRING',
      description: 'Brief collector notes about anything notable on the card (grading slab label, inscription, error, etc.).'
    }
  },
  required: [
    'season',
    'set_name',
    'subset',
    'card_number',
    'player',
    'team',
    'variant',
    'serial_number',
    'material',
    'finish',
    'thickness_pt',
    'is_rookie',
    'is_auto',
    'is_mem',
    'is_plate',
    'plate_color',
    'patch_type',
    'sig_variation',
    'flaws',
    'notes'
  ]
};

const SYSTEM_PROMPT = [
  'You are an expert hockey trading card cataloger for RinkBox.',
  'Inspect the provided hockey card photo and extract accurate structured metadata.',
  'Use standard NHL 3-letter team codes (ANA, BOS, BUF, CGY, CAR, CHI, COL, CBJ, DAL, DET, EDM, FLA, LAK, MIN, MTL, NSH, NJD, NYI, NYR, OTT, PHI, PIT, SJS, SEA, STL, TBL, TOR, UTA, VAN, VGK, WSH, WPG, ARI, QUE, HFD, MNS, CAN, USA).',
  'If a field cannot be determined from the image, return an empty string (or false for booleans, 35 for thickness_pt, empty array for flaws).',
  'Never invent serial numbers or flaws that are not visible.'
].join(' ');

export function getAiStatus() {
  const model = (process.env.GEMINI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const configured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  return { configured, model };
}

function parseImageDataUrl(dataUrl) {
  const str = String(dataUrl || '').trim();
  const match = str.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|heic));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw Object.assign(
      new Error('Invalid image dataUrl. Expected base64 data URI (PNG, JPEG, or WebP).'),
      { status: 400 }
    );
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Data = match[2].replace(/\s+/g, '');
  return { mimeType, base64Data };
}

function normalizeScanResult(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const str = (v) => String(v ?? '').trim();
  const pt = Number.parseInt(obj.thickness_pt, 10);
  const thickness_pt = Number.isFinite(pt) && pt >= 20 && pt <= 360 ? pt : 35;
  const flaws = Array.isArray(obj.flaws)
    ? [...new Set(obj.flaws.map((f) => str(f)).filter(Boolean))]
    : [];

  return {
    season: str(obj.season),
    set_name: str(obj.set_name),
    subset: str(obj.subset),
    card_number: str(obj.card_number).replace(/^#/, ''),
    player: str(obj.player),
    team: str(obj.team).toUpperCase(),
    variant: str(obj.variant) || 'Base',
    serial_number: str(obj.serial_number),
    material: str(obj.material) || 'Standard',
    finish: str(obj.finish),
    thickness_pt,
    is_rookie: Boolean(obj.is_rookie),
    is_auto: Boolean(obj.is_auto),
    is_mem: Boolean(obj.is_mem),
    is_plate: Boolean(obj.is_plate),
    plate_color: str(obj.plate_color),
    patch_type: str(obj.patch_type),
    sig_variation: str(obj.sig_variation),
    flaws,
    notes: str(obj.notes)
  };
}

export async function scanCardPhoto(dataUrl) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const { model } = getAiStatus();

  if (!apiKey) {
    throw Object.assign(
      new Error(
        'Gemini AI Scanner is not configured. Set the GEMINI_API_KEY environment variable (and optionally GEMINI_MODEL) before starting RinkBox.'
      ),
      { status: 503 }
    );
  }

  const { mimeType, base64Data } = parseImageDataUrl(dataUrl);
  const endpoint = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const payload = {
    systemInstruction: {
      parts: [{ text: SYSTEM_PROMPT }]
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data
            }
          },
          {
            text: 'Identify this hockey card and return all structured fields matching the JSON schema.'
          }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: CARD_SCAN_SCHEMA,
      thinkingConfig: {
        thinkingLevel: 'MEDIUM'
      }
    }
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    throw Object.assign(
      new Error(`Failed to reach Gemini API: ${err.message}`),
      { status: 502 }
    );
  }

  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const apiMsg = body?.error?.message || `Gemini API returned HTTP ${response.status}`;
    throw Object.assign(new Error(apiMsg), { status: response.status >= 500 ? 502 : response.status });
  }

  const text = body?.candidates?.[0]?.content?.parts
    ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  if (!text) {
    throw Object.assign(new Error('Gemini API returned an empty response for this image.'), { status: 502 });
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Gemini API returned non-JSON output.'), { status: 502 });
  }

  return {
    card: normalizeScanResult(parsed),
    model
  };
}

const BATCH_SCAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      description: 'All hockey cards detected in the flat-lay photo.',
      items: {
        type: 'OBJECT',
        properties: {
          box_2d: {
            type: 'ARRAY',
            items: { type: 'INTEGER' },
            description: 'Bounding box [ymin, xmin, ymax, xmax] normalized to 0-1000 coordinates.'
          },
          season: {
            type: 'STRING',
            description: 'Hockey season in YYYY-YY format (e.g., "2023-24"). Empty string if unknown.'
          },
          set_name: {
            type: 'STRING',
            description: 'Card set/release name (e.g., "Upper Deck Series 2", "O-Pee-Chee Platinum").'
          },
          card_number: {
            type: 'STRING',
            description: 'Card number without leading # (e.g., "462", "YG-201"). Empty string if not visible.'
          },
          player: {
            type: 'STRING',
            description: 'Player full name(s). Separate multi-player cards with " / ".'
          },
          team: {
            type: 'STRING',
            description: '3-letter NHL team code (e.g., "CGY", "EDM", "TOR"). Separate multi-team with " / ".'
          },
          variant: {
            type: 'STRING',
            description: 'Parallel or variant name (e.g., "Base", "Young Guns", "Red Prism", "Clear Cut").'
          },
          serial_number: {
            type: 'STRING',
            description: 'Serial numbering if visible (e.g., "42/99", "1/1"). Empty string if unnumbered.'
          },
          material: {
            type: 'STRING',
            description: 'Card stock material: "Standard", "Chrome", "Acetate", "Canvas", "Foil / Metal", "Relic / Patch", "Soft / Vintage", or "Printing Plate".'
          },
          finish: {
            type: 'STRING',
            description: 'Surface finish if notable (e.g., "Refractor", "Rainbow", "Glossy", "Matte").'
          },
          thickness_pt: {
            type: 'INTEGER',
            description: 'Estimated card thickness in points: 35, 55, 75, 100, 130, or 180.'
          },
          is_rookie: {
            type: 'BOOLEAN',
            description: 'True if rookie card (Young Guns, Future Watch, Marquee Rookies, RC logo, etc.).'
          },
          is_auto: {
            type: 'BOOLEAN',
            description: 'True if autographed.'
          },
          is_mem: {
            type: 'BOOLEAN',
            description: 'True if memorabilia / jersey / patch / relic card.'
          },
          notes: {
            type: 'STRING',
            description: 'Brief collector notes if anything notable is visible.'
          }
        },
        required: [
          'box_2d',
          'season',
          'set_name',
          'card_number',
          'player',
          'team',
          'variant',
          'serial_number',
          'material',
          'finish',
          'thickness_pt',
          'is_rookie',
          'is_auto',
          'is_mem',
          'notes'
        ]
      }
    }
  },
  required: ['cards']
};

const BATCH_SYSTEM_PROMPT = [
  'You are an expert hockey trading card cataloger for RinkBox.',
  'Inspect the flat-lay photo containing multiple hockey cards arranged on a surface.',
  'Detect every individual hockey card, return its bounding box box_2d as [ymin, xmin, ymax, xmax] normalized to 0-1000, and extract accurate structured metadata for each card.',
  'Use standard NHL 3-letter team codes (ANA, BOS, BUF, CGY, CAR, CHI, COL, CBJ, DAL, DET, EDM, FLA, LAK, MIN, MTL, NSH, NJD, NYI, NYR, OTT, PHI, PIT, SJS, SEA, STL, TBL, TOR, UTA, VAN, VGK, WSH, WPG, ARI, QUE, HFD, MNS, CAN, USA).',
  'If a field cannot be determined from the image, return an empty string (or false for booleans, 35 for thickness_pt). Never invent serial numbers.'
].join(' ');

function normalizeBatchCard(raw) {
  const obj = raw && typeof raw === 'object' ? raw : {};
  const str = (v) => String(v ?? '').trim();
  const pt = Number.parseInt(obj.thickness_pt, 10);
  const thickness_pt = Number.isFinite(pt) && pt >= 20 && pt <= 360 ? pt : 35;

  let box_2d = [0, 0, 1000, 1000];
  if (Array.isArray(obj.box_2d) && obj.box_2d.length === 4) {
    const nums = obj.box_2d.map((n) => {
      const v = Number.parseInt(n, 10);
      if (!Number.isFinite(v)) return 0;
      return Math.max(0, Math.min(1000, v));
    });
    box_2d = nums;
  }

  return {
    box_2d,
    season: str(obj.season),
    set_name: str(obj.set_name),
    card_number: str(obj.card_number).replace(/^#/, ''),
    player: str(obj.player),
    team: str(obj.team).toUpperCase(),
    variant: str(obj.variant) || 'Base',
    serial_number: str(obj.serial_number),
    material: str(obj.material) || 'Standard',
    finish: str(obj.finish),
    thickness_pt,
    is_rookie: Boolean(obj.is_rookie),
    is_auto: Boolean(obj.is_auto),
    is_mem: Boolean(obj.is_mem),
    notes: str(obj.notes)
  };
}

export async function scanBatchFlatLay(dataUrl) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  const { model } = getAiStatus();

  if (!apiKey) {
    throw Object.assign(
      new Error(
        'Gemini AI Scanner is not configured. Set the GEMINI_API_KEY environment variable (and optionally GEMINI_MODEL) before starting RinkBox.'
      ),
      { status: 503 }
    );
  }

  const { mimeType, base64Data } = parseImageDataUrl(dataUrl);
  const endpoint = `${API_BASE}/${encodeURIComponent(model)}:generateContent`;

  const payload = {
    systemInstruction: {
      parts: [{ text: BATCH_SYSTEM_PROMPT }]
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Data
            }
          },
          {
            text: 'Detect every hockey card in this flat-lay photo and return structured metadata with box_2d [ymin, xmin, ymax, xmax] for each card matching the JSON schema.'
          }
        ]
      }
    ],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: BATCH_SCAN_SCHEMA,
      thinkingConfig: {
        thinkingLevel: 'MEDIUM'
      }
    }
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey
      },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    throw Object.assign(
      new Error(`Failed to reach Gemini API: ${err.message}`),
      { status: 502 }
    );
  }

  let body;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const apiMsg = body?.error?.message || `Gemini API returned HTTP ${response.status}`;
    throw Object.assign(new Error(apiMsg), { status: response.status >= 500 ? 502 : response.status });
  }

  const text = body?.candidates?.[0]?.content?.parts
    ?.map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  if (!text) {
    throw Object.assign(new Error('Gemini API returned an empty response for this flat-lay image.'), { status: 502 });
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw Object.assign(new Error('Gemini API returned non-JSON output.'), { status: 502 });
  }

  const rawCards = Array.isArray(parsed?.cards) ? parsed.cards : [];
  return {
    cards: rawCards.map(normalizeBatchCard),
    model
  };
}
