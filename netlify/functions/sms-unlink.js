// Unlinks the signed-in member's phone from text-to-girlchan.
// The member's browser sends her login token; we look up her number ourselves, so she
// can only ever unlink her own phone.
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

exports.handler = async (event) => {
    if (event.httpMethod !== 'POST') return { statusCode: 405, body: 'Method Not Allowed' };
    try {
        const headers = {};
        Object.keys(event.headers || {}).forEach(k => { headers[k.toLowerCase()] = event.headers[k]; });
        const token = String(headers['authorization'] || '').replace(/^Bearer\s+/i, '');
        if (!token) return { statusCode: 401, body: JSON.stringify({ error: 'not signed in' }) };
        const decoded = await admin.auth().verifyIdToken(token);
        const uid = decoded.uid;

        const mine = await db.collection('phoneNumbers').where('uid', '==', uid).get();
        const batch = db.batch();
        mine.forEach(d => batch.delete(d.ref));
        batch.set(db.collection('users').doc(uid), { textingLinked: false }, { merge: true });
        await batch.commit();
        return { statusCode: 200, body: JSON.stringify({ ok: true, removed: mine.size }) };
    } catch (e) {
        console.error('sms-unlink failed:', e.message);
        return { statusCode: 401, body: JSON.stringify({ error: 'could not unlink' }) };
    }
};
