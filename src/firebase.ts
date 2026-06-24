import { initializeApp } from "firebase/app";
import { 
  getAuth, 
  GoogleAuthProvider, 
  signInWithPopup, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut,
  onAuthStateChanged,
  updateProfile
} from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  projectId: "endless-block-r6kl6",
  appId: "1:875118302610:web:645a65f6351e0d5dcc5d4b",
  apiKey: "AIzaSyB9RNr2lpEuOcsOl4PSsQQdATemcoVdep0",
  authDomain: "endless-block-r6kl6.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-35040636-14ec-4ff8-a778-8454c9687e9c",
  storageBucket: "endless-block-r6kl6.firebasestorage.app",
  messagingSenderId: "875118302610"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

// Configure Google Sign-In with Calendar & Gmail scopes requested upfront
export const getGoogleProvider = () => {
  const provider = new GoogleAuthProvider();
  // Request Google Calendar scope
  provider.addScope("https://www.googleapis.com/auth/calendar");
  // Request Gmail draft compose scope
  provider.addScope("https://www.googleapis.com/auth/gmail.compose");
  return provider;
};
