// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDKKAOOcuyNXL9m1Rpe_06l36FL7q748vQ",
  authDomain: "raulenrique-badec.firebaseapp.com",
  projectId: "raulenrique-badec",
  storageBucket: "raulenrique-badec.firebasestorage.app",
  messagingSenderId: "656940784815",
  appId: "1:656940784815:web:b26008d249c13a737cc85a",
  measurementId: "G-0QN184D1WN"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
