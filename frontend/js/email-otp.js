/* email-otp.js - Shared Real Email OTP Engine (100% Free Gmail/SMTP) */
(function () {
    let verificationSession = null;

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

    window.EmailOtpAuth = {
        async sendOtp({ email, phone, purpose }) {
            const normalizedEmail = String(email || '').trim().toLowerCase();
            const cleanedPhone = String(phone || '').replace(/\D/g, '').slice(-10);

            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
                throw new Error('Kripya sahi Email address daalein.');
            }
            if (cleanedPhone.length !== 10) {
                throw new Error('Kripya sahi 10-digit mobile number daalein.');
            }

            const res = await fetch(`${getBackendUrl()}/api/otp/send-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: normalizedEmail,
                    phone: cleanedPhone,
                    purpose: purpose || 'verify'
                })
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.verificationSession) {
                const err = new Error(data.message || 'Email OTP bhejne me problem aayi.');
                err.notInList = Boolean(data.notInList);
                throw err;
            }

            verificationSession = data.verificationSession;
            return { success: true, email: normalizedEmail, phone: cleanedPhone };
        },

        async verifyOtp({ email, phone, otp }) {
            const normalizedEmail = String(email || '').trim().toLowerCase();
            const cleanedPhone = String(phone || '').replace(/\D/g, '').slice(-10);
            const cleanedOtp = String(otp || '').replace(/\D/g, '').trim();

            if (cleanedOtp.length !== 6) {
                throw new Error('Kripya apni email inbox me aaya hua 6-digit OTP daalein.');
            }
            if (!verificationSession) {
                throw new Error('Pehle "Send Real Email OTP" par click karein.');
            }

            const res = await fetch(`${getBackendUrl()}/api/otp/verify-email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: normalizedEmail,
                    phone: cleanedPhone,
                    otp: cleanedOtp,
                    verificationSession
                })
            });

            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.verifiedToken) {
                throw new Error(data.message || 'OTP verification failed.');
            }

            return {
                success: true,
                verifiedToken: data.verifiedToken,
                email: normalizedEmail,
                phone: cleanedPhone
            };
        },

        reset() {
            verificationSession = null;
        }
    };
})();
