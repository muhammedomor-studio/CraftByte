// Google sign-in with Firebase Authentication.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const auth = getAuth(initializeApp(__FIREBASE__));
window.cbAuth = {
  get user() { return auth.currentUser; },
  token: () => auth.currentUser.getIdToken(),
  signIn: () => signInWithPopup(auth, new GoogleAuthProvider()),
  signOut: () => signOut(auth),
};
onAuthStateChanged(auth, () => dispatchEvent(new Event('cb-user')));
