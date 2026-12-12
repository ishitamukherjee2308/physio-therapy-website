/* firebase-config.js - Shared Real Mobile SMS OTP Engine (Firebase Phone Auth) */
(function () {
    /**
     * Option A: Paste your Firebase Web App config directly below.
     * Option B (Recommended): Leave empty here and set FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN,
     * FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET, FIREBASE_MESSAGING_SENDER_ID, FIREBASE_APP_ID
     * in your Netlify Environment Variables (fetched securely via /api/config/firebase).
     */
    const INLINE_FIREBASE_CONFIG = {
        apiKey: 'AIzaSyAKL0YkMqYwN4JawNNjYDbnj29bxjw6nOU',
        authDomain: 'phisyo-therapy-website.firebaseapp.com',
        projectId: 'phisyo-therapy-website',
        storageBucket: 'phisyo-therapy-website.firebasestorage.app',
        messagingSenderId: '66846807340',
        appId: '1:66846807340:web:380c480e0a7dd16e470889'
    };

    let activeConfig = null;
    let configChecked = false;
    let recaptchaVerifier = null;
    let confirmationResult = null;
    let lastContainerId = null;

    const getBackendUrl = () => {
        if (window.location.port === '5000') return '';
        if (window.location.protocol === 'file:') return 'http://localhost:5000';
        if (['localhost', '127.0.0.1'].includes(window.location.hostname) ||
            window.location.hostname.startsWith('192.168.') ||
            window.location.hostname.startsWith('10.')) {
            return `http://${window.location.hostname}:5000`;
        }
        return '';
    };

    const hasValidKeys = (cfg) => {
        return Boolean(
            cfg &&
            cfg.apiKey &&
            cfg.authDomain &&
            cfg.projectId &&
            cfg.appId &&
            !String(cfg.apiKey).includes('YOUR_') &&
            !String(cfg.projectId).includes('YOUR_')
        );
    };

    async function loadConfig() {
        if (hasValidKeys(activeConfig)) return activeConfig;
        if (hasValidKeys(INLINE_FIREBASE_CONFIG)) {
            activeConfig = INLINE_FIREBASE_CONFIG;
            configChecked = true;
            return activeConfig;
        }
        if (configChecked) return null;
        configChecked = true;

        try {
            const res = await fetch(`${getBackendUrl()}/api/config/firebase`, {
                headers: { 'Cache-Control': 'no-cache' }
            });
            if (res.ok) {
                const data = await res.json();
                if (data.configured && hasValidKeys(data.config)) {
                    activeConfig = data.config;
                    return activeConfig;
                }
            }
        } catch (err) {
            console.warn('Could not load runtime Firebase config:', err);
        }
        return null;
    }

    function ensureFirebaseApp(cfg) {
        if (typeof window.firebase === 'undefined') {
            throw new Error('Firebase Auth SDK load nahi ho paya. Please internet check karke page refresh karein.');
        }
        if (!window.firebase.apps.length) {
            window.firebase.initializeApp(cfg);
        }
        return window.firebase.auth();
    }

    function clearRecaptcha() {
        if (recaptchaVerifier) {
            try {
                recaptchaVerifier.clear();
            } catch (e) {}
            recaptchaVerifier = null;
        }
        if (lastContainerId) {
            const el = document.getElementById(lastContainerId);
            if (el) el.innerHTML = '';
        }
    }

    function mapFirebaseError(err) {
        const code = err?.code || '';
        switch (code) {
            case 'auth/invalid-phone-number':
                return 'Invalid mobile number format. Kripya sahi 10-digit Indian mobile number daalein.';
            case 'auth/too-many-requests':
                return 'Bahut zyada OTP attempts ho gaye hain. Kripya thodi der baad try karein.';
            case 'auth/quota-exceeded':
                return 'Daily SMS OTP quota limit exceed ho gayi hai. Firebase Console billing check karein.';
            case 'auth/billing-not-enabled':
                return 'India (+91) SMS OTP bhejne ke liye Firebase project me Blaze plan enable hona zaroori hai.';
            case 'auth/unauthorized-domain':
                return `Yeh domain (${window.location.hostname}) Firebase Authorized Domains me added nahi hai.`;
            case 'auth/captcha-check-failed':
                return 'reCAPTCHA verification fail hui. Page refresh karke dubara try karein.';
            case 'auth/operation-not-allowed':
                return `Firebase SMS blocked (${err?.message || code}). Aapke project me Spark plan ki jagah Blaze plan (Upgrade) aur Authentication -> Settings -> SMS region policy me India (+91) allow hona zaroori hai.`;
            case 'auth/invalid-verification-code':
                return 'Galat OTP code. Kripya apne mobile SMS me aaya hua sahi 6-digit OTP daalein.';
            case 'auth/code-expired':
                return 'OTP expire ho gaya hai. Kripya "Resend OTP" par click karke naya OTP mangwayein.';
            default:
                return err?.message || 'OTP process me error aaya. Please try again.';
        }
    }

    window.FirebasePhoneAuth = {
        async isConfigured() {
            const cfg = await loadConfig();
            return Boolean(cfg);
        },

        async sendOtp(phone10, containerId) {
            const cleaned = String(phone10 || '').replace(/\D/g, '').slice(-10);
            if (cleaned.length !== 10) {
                throw new Error('Please enter a valid 10-digit mobile number.');
            }

            const cfg = await loadConfig();
            if (!cfg) {
                throw new Error(
                    'Real SMS OTP bhejne ke liye Firebase Phone Auth keys abhi configured nahi hain. Netlify me FIREBASE_* environment variables ya frontend/js/firebase-config.js me apna Firebase config add karein.'
                );
            }

            const auth = ensureFirebaseApp(cfg);
            auth.languageCode = 'en';

            clearRecaptcha();
            lastContainerId = containerId;

            const container = document.getElementById(containerId);
            if (!container) {
                throw new Error('reCAPTCHA container missing on page.');
            }

            recaptchaVerifier = new window.firebase.auth.RecaptchaVerifier(containerId, {
                size: 'invisible'
            });

            try {
                const fullPhone = `+91${cleaned}`;
                confirmationResult = await auth.signInWithPhoneNumber(fullPhone, recaptchaVerifier);
                return { success: true, phone: cleaned, fullPhone };
            } catch (err) {
                clearRecaptcha();
                throw new Error(mapFirebaseError(err));
            }
        },

        async verifyOtp(code) {
            const otpCode = String(code || '').replace(/\D/g, '').trim();
            if (!otpCode || otpCode.length !== 6) {
                throw new Error('Kripya apne SMS me aaya hua 6-digit OTP enter karein.');
            }
            if (!confirmationResult) {
                throw new Error('Pehle "Send OTP" par click karke apne mobile par SMS OTP mangwayein.');
            }

            try {
                const credential = await confirmationResult.confirm(otpCode);
                const user = credential.user;
                const idToken = await user.getIdToken();
                return {
                    success: true,
                    idToken,
                    phoneNumber: user.phoneNumber,
                    uid: user.uid
                };
            } catch (err) {
                throw new Error(mapFirebaseError(err));
            }
        },

        reset() {
            confirmationResult = null;
            clearRecaptcha();
        }
    };
})();
