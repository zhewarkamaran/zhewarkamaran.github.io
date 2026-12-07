/* Firebase web settings for the Kezh orders app. These values are public by design: access is controlled by Firebase Auth and the Firestore rules. */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyCxssAKo_ad7KmfMw8SUbpw0iTkmUFrfgA",
  authDomain: "kezh-orders.firebaseapp.com",
  projectId: "kezh-orders",
  storageBucket: "kezh-orders.firebasestorage.app",
  messagingSenderId: "1089249018349",
  appId: "1:1089249018349:web:d153a58c7c93fb9c3027e4"
};
/* the factory manager's email: the first sign-in with this verified email becomes the owner */
window.KEZH_OWNER_EMAIL = 'zhewarkamaran12@gmail.com';
/* trial copy of the staff section: its data lives under hr/test, and the orders section is switched off here */
window.KEZH_ENV = 'test';
window.KEZH_ORDERS = false;
