importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');
var p = new URL(self.location).searchParams;
try {
  firebase.initializeApp(JSON.parse(decodeURIComponent(p.get('cfg')||'{}')));
  firebase.messaging(); // notification型のメッセージはFCMが自動で表示します
} catch(e) {}
self.addEventListener('notificationclick', function(e){
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window'}).then(function(l){
    if(l.length) return l[0].focus();
    return clients.openWindow('./index.html');
  }));
});
