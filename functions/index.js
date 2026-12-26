const { onValueCreated } = require('firebase-functions/v2/database');
const admin = require('firebase-admin');
admin.initializeApp();

// アプリが notifQueue に書き込むたびに、登録済み全端末へプッシュ通知を送信
exports.sendPush = onValueCreated({ ref: '/notifQueue/{id}', region: 'asia-southeast1' }, async (event) => {
  const n = event.data.val() || {};
  const snap = await admin.database().ref('fcmTokens').get();
  const tokens = Object.values(snap.val() || {}).map(v => v.token).filter(Boolean);
  if (!tokens.length) return;
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    notification: { title: 'EN | ' + (n.title || ''), body: n.body || '' },
    webpush: { fcmOptions: { link: './index.html' } }
  });
  // 無効になった端末トークンを掃除
  const bad = [];
  res.responses.forEach((r, i) => { if (!r.success) bad.push(tokens[i]); });
  if (bad.length) {
    const all = snap.val();
    await Promise.all(Object.keys(all).filter(k => bad.includes(all[k].token)).map(k => admin.database().ref('fcmTokens/' + k).remove()));
  }
  await event.data.ref.remove();
});
