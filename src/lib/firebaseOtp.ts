"use client";

export interface FirebaseConfirmationResult {
  confirm: (verificationCode: string) => Promise<unknown>;
}

const FIREBASE_CONFIG = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
};

export function isFirebaseOtpConfigured(): boolean {
  return Boolean(
    FIREBASE_CONFIG.apiKey &&
      FIREBASE_CONFIG.authDomain &&
      FIREBASE_CONFIG.projectId
  );
}

export function formatEgyptPhone(raw: string): string {
  const digits = raw.replace(/[^0-9+]/g, "");
  if (digits.startsWith("+")) return digits;
  if (digits.startsWith("20") && digits.length >= 12) return `+${digits}`;
  if (digits.startsWith("01") && digits.length === 11) return `+2${digits}`;
  return `+20${digits.replace(/^0+/, "")}`;
}

export async function sendFirebasePhoneOtp(
  rawPhone: string,
  recaptchaContainerId: string
): Promise<FirebaseConfirmationResult> {
  if (!isFirebaseOtpConfigured()) {
    throw new Error("FIREBASE_NOT_CONFIGURED");
  }

  const appUrl = "https://www.gstatic.com/firebasejs/11.0.1/firebase-app.js";
  const authUrl = "https://www.gstatic.com/firebasejs/11.0.1/firebase-auth.js";

  const firebaseApp = await import(/* webpackIgnore: true */ appUrl);
  const firebaseAuth = await import(/* webpackIgnore: true */ authUrl);

  const apps = firebaseApp.getApps();
  const app = apps.length > 0 ? apps[0] : firebaseApp.initializeApp(FIREBASE_CONFIG);
  const auth = firebaseAuth.getAuth(app);
  auth.languageCode = "ar";

  const win = window as unknown as {
    __sofraRecaptcha?: { clear?: () => void };
  };
  if (win.__sofraRecaptcha?.clear) {
    try {
      win.__sofraRecaptcha.clear();
    } catch {
      // ignore
    }
  }

  const verifier = new firebaseAuth.RecaptchaVerifier(auth, recaptchaContainerId, {
    size: "invisible",
  });
  win.__sofraRecaptcha = verifier;

  const formattedPhone = formatEgyptPhone(rawPhone);
  const confirmation = await firebaseAuth.signInWithPhoneNumber(auth, formattedPhone, verifier);
  return confirmation as FirebaseConfirmationResult;
}
