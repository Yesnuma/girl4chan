// Text to Girlchan: receives texts sent to the Girlchan phone number (Telnyx webhook)
// and turns a texted listing link into a find on the sender's profile.
//
//   "https://www.ebay.com/itm/123 #bags"  -> saved as a find, added to the Bags album
//   "GC 482913"                           -> links this phone number to an account
//
// Texting is a premium perk: only numbers linked to a premium account can save finds.
// Texts from unlinked numbers, and texts with no link to an approved shopping site, are
// ignored without a reply, so junk never costs more than the one incoming text.
//
// Nothing here runs until these are set in Netlify: TELNYX_PUBLIC_KEY, TELNYX_API_KEY,
// TELNYX_NUMBER. Optional settings:
//   SMS_FAILURE_REPLIES=off     stop the "that link didn't go through" texts
//   SMS_REPLY_DAILY_LIMIT=20    most replies one phone number can get per day (default 20)
//   SMS_WELCOME=off             skip the one-time welcome when a phone is linked
// Phone numbers are stored only in the phoneNumbers collection, which must be closed to
// the public in the Firestore rules before this is switched on.

const crypto = require('crypto');
const fetch = require('node-fetch');
const admin = require('firebase-admin');

if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert({
            projectId: process.env.FIREBASE_PROJECT_ID,
            clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
            privateKey: (process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
        })
    });
}
const db = admin.firestore();
const SITE = process.env.URL || 'https://girlchan.shopfinds.app';

function rawBody(event) {
    return event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString('utf8') : (event.body || '');
}

// Telnyx signs each webhook (ed25519 over "timestamp|body"); anything unsigned is ignored.
function isFromTelnyx(event, body) {
    try {
        const pub = process.env.TELNYX_PUBLIC_KEY;
        const headers = {};
        Object.keys(event.headers || {}).forEach(k => { headers[k.toLowerCase()] = event.headers[k]; });
        const sig = headers['telnyx-signature-ed25519'];
        const ts = headers['telnyx-timestamp'];
        if (!pub || !sig || !ts) return false;
        if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
        const key = crypto.createPublicKey({
            key: Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), Buffer.from(pub, 'base64')]),
            format: 'der', type: 'spki'
        });
        return crypto.verify(null, Buffer.from(ts + '|' + body), key, Buffer.from(sig, 'base64'));
    } catch (e) {
        return false;
    }
}

// Shopping sites a texted link may come from (their short share links included).
const ALLOWED_HOSTS = [
    'ebay.com', 'ebay.us', 'ebay.ca', 'ebay.co.uk',
    'poshmark.com', 'posh.mk',
    'vinted.com', 'vinted.co.uk',
    'etsy.com', 'etsy.me',
    'depop.com', 'depop.app.link',
    'mercari.com', 'merc.li',
    'grailed.com',
    'therealreal.com',
    'vestiairecollective.com'
];
function isAllowedLink(url) {
    try {
        const host = new URL(url).hostname.toLowerCase();
        return ALLOWED_HOSTS.some(h => host === h || host.endsWith('.' + h));
    } catch (e) { return false; }
}

const WELCOME = "welcome to girlchan direct msg! save this number and text us the links to your finds for a quick, easy way to upload straight to girlchan. want it directly in an album? end with # and the album name, like #bags or #coquette. no album by that name? we'll make one. reply HELP for help or STOP to leave. msg & data rates may apply";
const MSG = {
    linkFailed: "girlchan direct msg: that link didn't go through. the listing might be gone or we couldn't find a photo. try another one! reply STOP to leave",
    badCode: "girlchan direct msg: that code didn't match or it expired. grab a new one on your profile. reply STOP to leave",
    notPremium: "girlchan direct msg: texting your finds is a premium perk. you can upgrade on your profile at girlchan.shopfinds.app. reply STOP to leave",
    oops: "girlchan direct msg: something went wrong on our end saving that. try again in a minute. reply STOP to leave"
};

// A cap on replies per phone number per day, so nothing can loop or run up a bill.
// The number itself is not stored here, only a scrambled version of it.
async function underReplyLimit(to) {
    const limit = parseInt(process.env.SMS_REPLY_DAILY_LIMIT || '20', 10);
    if (!(limit > 0)) return true;
    const day = new Date().toISOString().slice(0, 10);
    const id = crypto.createHash('sha256').update(to).digest('hex').slice(0, 24) + '_' + day;
    const ref = db.collection('smsReplies').doc(id);
    try {
        return await db.runTransaction(async (t) => {
            const snap = await t.get(ref);
            const count = snap.exists ? (snap.data().count || 0) : 0;
            if (count >= limit) return false;
            t.set(ref, { count: count + 1, day: day }, { merge: true });
            return true;
        });
    } catch (e) { console.error('reply limit check failed:', e.message); return false; }
}

async function reply(to, text, always) {
    if (!always && String(process.env.SMS_FAILURE_REPLIES || '').toLowerCase() === 'off') return;
    if (!process.env.TELNYX_API_KEY || !process.env.TELNYX_NUMBER) return;
    if (!(await underReplyLimit(to))) { console.warn('reply skipped: daily limit reached'); return; }
    try {
        await fetch('https://api.telnyx.com/v2/messages', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + process.env.TELNYX_API_KEY },
            body: JSON.stringify({ from: process.env.TELNYX_NUMBER, to: to, text: text })
        });
    } catch (e) { console.error('reply failed:', e.message); }
}

async function callSite(fn, payload) {
    const res = await fetch(SITE + '/.netlify/functions/' + fn, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    });
    return res.json();
}

const albumKey = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

async function isPremium(uid) {
    const snap = await db.collection('users').doc(uid).get();
    return snap.exists && snap.data().premium === true;
}

async function linkPhone(from, code) {
    const ref = db.collection('phoneLinkCodes').doc(code);
    const snap = await ref.get();
    const data = snap.exists ? snap.data() : null;
    const expires = data && data.expiresAt && data.expiresAt.toMillis ? data.expiresAt.toMillis() : 0;
    if (!data || !data.uid || expires < Date.now()) {
        await reply(from, MSG.badCode);
        return;
    }
    if (!(await isPremium(data.uid))) {
        await reply(from, MSG.notPremium);
        return;
    }
    const already = await db.collection('phoneNumbers').doc(from).get();
    const firstTime = !(already.exists && already.data().uid === data.uid);
    // one number per account: drop any older number for this account
    const old = await db.collection('phoneNumbers').where('uid', '==', data.uid).get();
    const batch = db.batch();
    old.forEach(d => { if (d.id !== from) batch.delete(d.ref); });
    batch.set(db.collection('phoneNumbers').doc(from), { uid: data.uid, linkedAt: new Date() });
    batch.set(db.collection('users').doc(data.uid), { textingLinked: true }, { merge: true });
    batch.delete(ref);
    await batch.commit();
    if (firstTime && String(process.env.SMS_WELCOME || '').toLowerCase() !== 'off') await reply(from, WELCOME, true);
}

async function addFind(from, uid, text) {
    // first link from an approved shopping site; anything else is ignored without a reply
    const urlMatch = (text.match(/https?:\/\/[^\s]+/gi) || [])
        .map(raw => ({ raw: raw, url: raw.replace(/[)\].,!?]+$/, '') }))
        .find(m => isAllowedLink(m.url));
    if (!urlMatch) return 'ignored';
    // a lapsed premium account is told once, then its texts are ignored until she renews
    const phoneRef = db.collection('phoneNumbers').doc(from);
    if (!(await isPremium(uid))) {
        const p = await phoneRef.get();
        if (!(p.exists && p.data().lapsedNotified === true)) {
            await reply(from, MSG.notPremium);
            await phoneRef.set({ lapsedNotified: true }, { merge: true });
        }
        return 'not-premium';
    }
    const url = urlMatch.url;
    const hashtags = [...new Set((text.replace(urlMatch.raw, ' ').match(/#[\p{L}\p{N}_-]+/gu) || []).map(h => h.slice(1)))];

    let info = {};
    try { info = await callSite('link-extractor', { url: url }); } catch (e) { info = { error: e.message }; }
    const imageUrl = info && (info.image || info.imageUrl);
    if (!imageUrl) {
        await reply(from, MSG.linkFailed);
        return 'link-failed';
    }

    const userSnap = await db.collection('users').doc(uid).get();
    const campaignId = userSnap.exists ? (userSnap.data().ebayAffiliateCode || null) : null;
    let link = (info && info._resolved) || url;
    if (campaignId && /ebay\.(com|us)/i.test(link)) {
        try { const u = new URL(link); u.searchParams.set('campid', campaignId); link = u.toString(); } catch (e) {}
    }

    const imageRef = await db.collection('images').add({
        imageUrl: imageUrl, link: link, userId: uid, createdAt: new Date(),
        tags: [], aiTags: [], source: 'text'
    });

    // albums named by hashtag; an unknown hashtag starts a new album
    const albumRefs = [];
    if (hashtags.length) {
        const mine = await db.collection('showcases').where('ownerId', '==', uid).get();
        for (const tag of hashtags) {
            const match = mine.docs.find(d => albumKey(d.data().name) === albumKey(tag));
            const slot = { imageId: imageRef.id, imageUrl: imageUrl, link: link, tags: [] };
            if (match) {
                const slots = (match.data().slots || []).filter(Boolean);
                slots.unshift(slot);
                await match.ref.update({ slots: slots });
                albumRefs.push(match.ref);
            } else {
                const created = await db.collection('showcases').add({
                    ownerId: uid, name: tag, cols: 3, rows: 4, fillTag: '',
                    displayMode: 'grid', visibility: 'public', slots: [slot], createdAt: new Date()
                });
                albumRefs.push(created);
            }
        }
    }

    // AI tags last, so a slow tagger never loses the find
    try {
        const tagged = await callSite('ai-tagger', { image: imageUrl });
        const tags = Array.isArray(tagged.tags) ? tagged.tags : [];
        if (tags.length) {
            await imageRef.update({ tags: tags, aiTags: tags });
            for (const ref of albumRefs) {
                const s = await ref.get();
                const slots = (s.data().slots || []).map(sl => (sl && sl.imageId === imageRef.id) ? Object.assign({}, sl, { tags: tags }) : sl);
                await ref.update({ slots: slots });
            }
        }
    } catch (e) { console.error('tagging failed:', e.message); }
    try { await phoneRef.set({ lapsedNotified: false }, { merge: true }); } catch (e) {}
    return 'saved';
}

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
    const body = rawBody(event);
    if (!isFromTelnyx(event, body)) { console.warn('ignored: not a signed Telnyx webhook'); return { statusCode: 401, body: 'unauthorized' }; }

    let payload;
    try {
        const parsed = JSON.parse(body);
        if (!parsed.data || parsed.data.event_type !== 'message.received') return { statusCode: 200, body: 'ignored' };
        payload = parsed.data.payload || {};
    } catch (e) { return { statusCode: 400, body: 'bad body' }; }

    const from = payload.from && payload.from.phone_number;
    const text = String(payload.text || '').trim();
    if (!from) return { statusCode: 200, body: 'no sender' };

    // handle each text once, even if the webhook is delivered twice
    try { await db.collection('smsInbound').doc(String(payload.id || crypto.randomUUID())).create({ at: new Date() }); }
    catch (e) { return { statusCode: 200, body: 'duplicate' }; }

    try {
        const code = text.match(/^gc[\s-]?(\d{6})$/i);
        if (code) { await linkPhone(from, code[1]); return { statusCode: 200, body: 'ok' }; }

        const phone = await db.collection('phoneNumbers').doc(from).get();
        // numbers that aren't linked to an account are ignored, with no reply
        if (!phone.exists) return { statusCode: 200, body: 'unlinked' };
        const outcome = await addFind(from, phone.data().uid, text);
        console.log('text handled:', outcome);
    } catch (e) {
        console.error('sms-inbound failed:', e);
        await reply(from, MSG.oops);
    }
    return { statusCode: 200, body: 'ok' };
};
