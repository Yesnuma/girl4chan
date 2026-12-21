const fetch = require('node-fetch');
const MASTER_TAG_LIST = [
    'baby-tee', 'tank-top', 'crop-top', 'halter-top', 'tube-top', 'butterfly-top',
    'hoodie', 'cardigan', 'sweater', 'blazer', 'jacket', 'corset', 'bodysuit',
    'long-sleeve-top', 'graphic-tee', 'turtleneck', 'polo', 'zip-up',
    'low-rise-jeans', 'cargo-pants', 'mini-skirt', 'maxi-skirt', 'midi-skirt',
    'pleated-skirt', 'denim-skirt', 'flare-jeans', 'baggy-jeans', 'shorts',
    'yoga-pants', 'leggings', 'sweatpants', 'track-pants', 'bike-shorts',
    'wide-leg-pants', 'straight-leg-jeans', 'skinny-jeans', 'mom-jeans',
    'mini-dress', 'midi-dress', 'maxi-dress', 'slip-dress', 'sundress',
    'party-dress', 'bodycon-dress', 'babydoll-dress', 'romper', 'jumpsuit',
    'platform-shoes', 'heels', 'sneakers', 'boots', 'mary-janes', 'ballet-flats',
    'bag', 'belt', 'sunglasses', 'jewelry', 'hair-clip',
    'y2k', 'grunge', 'coquette', 'cottagecore', 'mcbling', 'indie-sleaze',
    'cyber-y2k', 'streetwear', '90s', '00s', 'vintage', 'preppy', 'goth',
    'rhinestones', 'lace', 'distressed', 'graphic-print', 'butterfly',
    'velvet', 'mesh', 'sequins', 'denim', 'leather', 'satin', 'knit',
    'fur-trim', 'ruffles', 'cutout', 'tie-dye', 'plaid', 'floral',
    'pink', 'baby-blue', 'black', 'white', 'hot-pink', 'lavender',
    'lime-green', 'silver', 'gold', 'red', 'purple', 'yellow', 'brown',
    'grey', 'orange', 'green', 'blue',
    'party', 'casual', 'edgy', 'girly', 'sexy',
    'cute', 'sporty', 'elegant', 'romantic',
    'boho', 'minimalist', 'maximalist', 'old-money', 'clean-girl', 'mob-wife', 'coastal',
    '70s', '80s', '2010s',
    'fringe', 'embroidered', 'beaded', 'sheer', 'cropped',
    'animal-print', 'stripes', 'polka-dot', 'camo', 'checkered',
    'numbers',
    'office-siren', 'off-shoulder', 'oversized', 'fitted', 'high-waisted',
    'low-rise', 'backless', 'strapless', 'asymmetric',
    'western', 'biker', 'ballet-core', 'quiet-luxury', 'dark-academia',
    'light-academia', 'fairy-grunge', 'coastal-grandmother',
    'matching-set', 'two-piece', 'layered',
    'logo', 'brand-name', 'designer', 'handmade',
    'chunky', 'dainty', 'statement-piece',
    'summer', 'winter', 'fall', 'spring',
    'going-out', 'date-night', 'festival', 'workwear',
    'retro', 'retro-sportswear', 'band-tee', 'graphic-sweatshirt', 'cable-knit', 'tailored',
    'indie', 'indie-vanguard', 'contemporary-classic',
    'monochrome', 'neutral', 'earth-tones', 'pastel',
    'silk', 'cashmere', 'linen', 'wool', 'corduroy', 'suede',
    'chunky-sole', 'kitten-heel', 'mules', 'sandals', 'loafers',
    'track-jacket', 'windbreaker', 'varsity',
    'pearl', 'chain', 'hoop-earrings', 'pendant',
    'tote-bag', 'crossbody', 'clutch', 'shoulder-bag', 'backpack',
    'wrap-dress', 'shirt-dress', 'sweater-vest', 'puffer', 'trench-coat',
    'duster', 'cape', 'poncho', 'kimono',
    'high-neck', 'v-neck', 'scoop-neck', 'square-neck',
    'ruched', 'smocked', 'tiered', 'ribbed', 'quilted',
    'color-block', 'ombre', 'abstract-print', 'geometric',
    'neon', 'metallic', 'iridescent', 'holographic',
    'cargo', 'utility', 'military', 'nautical',
    'lingerie-style', 'corset-detail', 'bustier',
    'platform-boots', 'cowboy-boots', 'combat-boots', 'knee-high', 'ankle-boots',
    'watch', 'scarf', 'hat', 'beanie', 'beret', 'headband',
    'ring', 'bracelet', 'necklace', 'choker', 'anklet',
    'mini-bag', 'bucket-bag', 'satchel', 'fanny-pack',
    'set', 'coord', 'button-up', 'henley', 'cami',
    'wide-collar', 'peter-pan-collar', 'mandarin-collar',
    'raw-hem', 'frayed', 'patchwork', 'crochet', 'macrame',
    'tropical', 'hawaiian', 'paisley', 'damask', 'houndstooth',
    'pinstripe', 'gingham', 'argyle', 'herringbone',
    'multi-color', 'two-tone', 'cream', 'burgundy', 'navy', 'olive', 'mustard', 'coral', 'teal', 'mauve',
'text', 'princess-sleeve',
'top', 'jacket', 'dress', 'pants', 'skirt', 'shorts', 'jumpsuit', 'shoes', 'bag', 'jewelry', 'hat', 'accessories', 'swimwear', 'misc'


];

// ── tag cleanup: one spelling per tag ──
// Known doubles the AI produces, mapped to the spelling we keep.
const TAG_SYNONYMS = {
    'striped': 'stripes', 'stripe': 'stripes',
    'multicolor': 'multi-color', 'multicolored': 'multi-color', 'multi-colored': 'multi-color',
    'camouflage': 'camo',
    'embroidery': 'embroidered',
    '2000s': '00s', '1990s': '90s', '1980s': '80s', '1970s': '70s',
    'number': 'numbers',
    'gray': 'grey',
    'polka-dots': 'polka-dot',
    'checked': 'checkered', 'checker': 'checkered',
    'tops': 'top', 'bags': 'bag', 'hats': 'hat'
};
// loose key so "stripes"/"striped", "boot"/"boots" land together
function tagStem(tag) {
    let t = String(tag).toLowerCase().replace(/[^a-z0-9]/g, '');
    for (const suf of ['es', 'ed', 's', 'e']) {
        if (t.endsWith(suf) && t.length - suf.length >= 4) { t = t.slice(0, -suf.length); break; }
    }
    return t;
}
const MASTER_BY_STEM = {};
MASTER_TAG_LIST.forEach(t => { const k = tagStem(t); if (!MASTER_BY_STEM[k]) MASTER_BY_STEM[k] = t; });
function cleanTags(tags) {
    const out = [];
    (Array.isArray(tags) ? tags : []).forEach(raw => {
        let t = String(raw || '').toLowerCase().trim().replace(/[\s_]+/g, '-');
        if (!t) return;
        if (TAG_SYNONYMS[t]) t = TAG_SYNONYMS[t];
        else if (!MASTER_TAG_LIST.includes(t) && MASTER_BY_STEM[tagStem(t)]) t = MASTER_BY_STEM[tagStem(t)];
        if (!out.includes(t)) out.push(t);
    });
    return out;
}

// Some image hosts (Etsy) refuse to serve the AI directly, so we download the photo
// ourselves and hand it over as data.
const DOWNLOAD_FIRST_HOSTS = ['etsystatic.com'];
async function downloadAsDataUrl(url) {
    const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; girlchan-tagger)' } });
    if (!res.ok) throw new Error('image download failed: ' + res.status);
    const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
    const buf = res.buffer ? await res.buffer() : Buffer.from(await res.arrayBuffer());
    if (buf.length > 8 * 1024 * 1024) throw new Error('image too large');
    return 'data:' + type + ';base64,' + buf.toString('base64');
}

async function askForTags(prompt, image) {
    const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
            model: "gpt-4o",
            messages: [{
                role: "user",
                content: [
                    { type: "text", text: prompt },
                    { type: "image_url", image_url: { url: image } }
                ]
            }],
            max_tokens: 300
        })
    });
    const data = await response.json();
    if (!data.choices || !data.choices[0]) throw new Error((data.error && data.error.message) || 'no answer from tagger');
    let content = data.choices[0].message.content.trim();
    content = content.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    return JSON.parse(content);
}

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 405, body: 'Method Not Allowed' };
    }

    try {
        const { image } = JSON.parse(event.body);
        
        const prompt = `Analyze this fashion item image and return ONLY tags from this exact list: ${MASTER_TAG_LIST.join(', ')}.

Important instructions:
- Return between 5-15 tags that best describe the item
- Only use tags from the provided list (no variations or new tags)
- Focus on: item type, aesthetic/era, dominant colors, notable details, and overall vibe - ALWAYS include exactly one broad category: top, jacket, dress, pants, skirt, shorts, jumpsuit, shoes, bag, jewelry, hat, accessories, swimwear, or misc

- Return ONLY a JSON array of strings, nothing else

Respond with just the JSON array, no other text.`;

        const isUrl = typeof image === 'string' && /^https?:\/\//i.test(image);
        let host = '';
        if (isUrl) { try { host = new URL(image).hostname; } catch (e) {} }
        const downloadFirst = isUrl && DOWNLOAD_FIRST_HOSTS.some(h => host === h || host.endsWith('.' + h));

        let rawTags;
        if (downloadFirst) {
            rawTags = await askForTags(prompt, await downloadAsDataUrl(image));
        } else {
            try {
                rawTags = await askForTags(prompt, image);
            } catch (firstError) {
                // the AI could not use the link as given: fetch the photo ourselves and try once more
                if (!isUrl) throw firstError;
                rawTags = await askForTags(prompt, await downloadAsDataUrl(image));
            }
        }
        const tags = cleanTags(rawTags);

        return {
            statusCode: 200,
            body: JSON.stringify({ tags })
        };
    } catch (error) {
        return {
            statusCode: 500,
            body: JSON.stringify({ error: error.message })
        };
    }
};
