/* APPOINTMENT & REAL EMAIL OTP INTEGRATION LOGIC */
document.addEventListener('DOMContentLoaded', () => {
    const appointmentForm = document.getElementById('appointmentForm');
    const modal = document.getElementById('confirmModal');
    const closeModal = document.getElementById('closeModal');

    const phoneInput = document.getElementById('phone');
    const emailInput = document.getElementById('email');
    const sendOtpBtn = document.getElementById('sendApptOtpBtn');
    const verifiedBadge = document.getElementById('apptVerifiedBadge');
    const otpPanel = document.getElementById('apptOtpPanel');
    const sentEmailSpan = document.getElementById('apptSentEmail');
    const otpInput = document.getElementById('apptOtpInput');
    const verifyOtpBtn = document.getElementById('verifyApptOtpBtn');
    const resendOtpBtn = document.getElementById('resendApptOtpBtn');
    const countdownWrap = document.getElementById('apptCountdownWrap');
    const timerVal = document.getElementById('apptTimerVal');
    const otpMsg = document.getElementById('apptOtpMsg');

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
    const backendUrl = getBackendUrl();

    let verifiedPhone = '';
    let verifiedEmail = '';
    let verifiedToken = '';
    let countdownTimer = null;

    const showOtpMsg = (text, type = 'error') => {
        if (!otpMsg) return;
        otpMsg.textContent = text;
        otpMsg.className = text ? `otp-status-msg ${type}` : 'otp-status-msg';
    };

    const startCountdown = (seconds = 60) => {
        if (countdownTimer) clearInterval(countdownTimer);
        let remaining = seconds;
        if (resendOtpBtn) resendOtpBtn.disabled = true;
        if (countdownWrap) countdownWrap.hidden = false;
        if (timerVal) timerVal.textContent = remaining;

        countdownTimer = setInterval(() => {
            remaining--;
            if (timerVal) timerVal.textContent = remaining;
            if (remaining <= 0) {
                clearInterval(countdownTimer);
                if (resendOtpBtn) resendOtpBtn.disabled = false;
                if (countdownWrap) countdownWrap.hidden = true;
            }
        }, 1000);
    };

    const resetVerification = () => {
        verifiedPhone = '';
        verifiedEmail = '';
        verifiedToken = '';
        if (verifiedBadge) verifiedBadge.hidden = true;
        if (otpPanel) otpPanel.hidden = true;
        if (sendOtpBtn) {
            sendOtpBtn.disabled = false;
            sendOtpBtn.textContent = '📧 Send Real Email OTP';
        }
        window.EmailOtpAuth?.reset();
    };

    const handleIdentityChange = () => {
        const cleanedPhone = (phoneInput?.value || '').replace(/\D/g, '').slice(-10);
        const currentEmail = (emailInput?.value || '').trim().toLowerCase();
        if (verifiedToken && (cleanedPhone !== verifiedPhone || currentEmail !== verifiedEmail)) {
            resetVerification();
            showOtpMsg('Phone ya Email change hua hai — kripya dubara Email OTP verify karein.', 'error');
        } else if (otpMsg?.classList.contains('error')) {
            showOtpMsg('');
        }
    };

    phoneInput?.addEventListener('input', handleIdentityChange);
    emailInput?.addEventListener('input', handleIdentityChange);

    const handleSendOtp = async () => {
        const cleanedPhone = (phoneInput?.value || '').replace(/\D/g, '').slice(-10);
        const email = (emailInput?.value || '').trim().toLowerCase();

        if (cleanedPhone.length !== 10) {
            showOtpMsg('Kripya sahi 10-digit mobile number daalein.', 'error');
            phoneInput?.focus();
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            showOtpMsg('Kripya sahi Email address daalein jahan OTP aayega.', 'error');
            emailInput?.focus();
            return;
        }
        if (!window.EmailOtpAuth) {
            showOtpMsg('OTP service load nahi hui. Kripya page refresh karein.', 'error');
            return;
        }

        if (sendOtpBtn) {
            sendOtpBtn.disabled = true;
            sendOtpBtn.textContent = '⏳ Sending Email OTP...';
        }
        showOtpMsg('');

        try {
            await window.EmailOtpAuth.sendOtp({ email, phone: cleanedPhone, purpose: 'appointment' });
            if (sentEmailSpan) sentEmailSpan.textContent = email;
            if (otpPanel) otpPanel.hidden = false;
            if (otpInput) {
                otpInput.value = '';
                otpInput.focus();
            }
            startCountdown(60);
            showOtpMsg(`Real Email OTP ${email} par bhej diya gaya hai. Email inbox check karein.`, 'success');
            if (sendOtpBtn) sendOtpBtn.textContent = '📧 Resend Email OTP';
        } catch (err) {
            if (otpPanel) otpPanel.hidden = true;
            showOtpMsg(err.message || 'Email OTP bhejne me error aaya.', 'error');
            if (sendOtpBtn) sendOtpBtn.textContent = '📧 Send Real Email OTP';
        } finally {
            if (sendOtpBtn) sendOtpBtn.disabled = false;
        }
    };

    sendOtpBtn?.addEventListener('click', handleSendOtp);
    resendOtpBtn?.addEventListener('click', handleSendOtp);

    verifyOtpBtn?.addEventListener('click', async () => {
        const cleanedPhone = (phoneInput?.value || '').replace(/\D/g, '').slice(-10);
        const email = (emailInput?.value || '').trim().toLowerCase();
        const code = (otpInput?.value || '').replace(/\D/g, '').trim();

        if (code.length !== 6) {
            showOtpMsg('Kripya apni email me aaya hua 6-digit OTP daalein.', 'error');
            otpInput?.focus();
            return;
        }

        if (verifyOtpBtn) {
            verifyOtpBtn.disabled = true;
            verifyOtpBtn.textContent = '⏳ Verifying...';
        }
        showOtpMsg('');

        try {
            const res = await window.EmailOtpAuth.verifyOtp({ email, phone: cleanedPhone, otp: code });
            verifiedPhone = cleanedPhone;
            verifiedEmail = email;
            verifiedToken = res.verifiedToken;

            if (otpPanel) otpPanel.hidden = true;
            if (verifiedBadge) verifiedBadge.hidden = false;
            if (sendOtpBtn) {
                sendOtpBtn.disabled = true;
                sendOtpBtn.textContent = '✅ OTP Verified';
            }
            if (countdownTimer) clearInterval(countdownTimer);
            showOtpMsg('Email OTP successfully verify ho gaya! Ab "Confirm Appointment" par click karein.', 'success');
        } catch (err) {
            showOtpMsg(err.message || 'OTP verify nahi ho paya. Sahi 6-digit code daalein.', 'error');
        } finally {
            if (verifyOtpBtn) {
                verifyOtpBtn.disabled = false;
                verifyOtpBtn.textContent = '🔓 Verify OTP';
            }
        }
    });

    revealElements();

    /* 1. FORM SUBMISSION & BACKEND CONNECTION */
    if (appointmentForm) {
        appointmentForm.addEventListener('submit', async (e) => {
            e.preventDefault();

            const cleanedPhone = (phoneInput?.value || '').replace(/\D/g, '').slice(-10);
            const email = (emailInput?.value || '').trim().toLowerCase();

            if (cleanedPhone.length !== 10) {
                showOtpMsg('Kripya sahi 10-digit mobile number daalein.', 'error');
                phoneInput?.focus();
                return;
            }
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                showOtpMsg('Kripya sahi Email address daalein.', 'error');
                emailInput?.focus();
                return;
            }

            if (!verifiedToken || verifiedPhone !== cleanedPhone || verifiedEmail !== email) {
                showOtpMsg('Appointment confirm karne se pehle upar "Send Real Email OTP" par click karke OTP verify karein.', 'error');
                if (otpPanel && !otpPanel.hidden) {
                    otpInput?.focus();
                } else {
                    sendOtpBtn?.focus();
                }
                return;
            }

            const submitBtn = appointmentForm.querySelector('.btn') || appointmentForm.querySelector('button[type="submit"]');
            const originalText = submitBtn ? submitBtn.innerText : 'Confirm Appointment';

            if (submitBtn) {
                submitBtn.innerText = 'Processing...';
                submitBtn.disabled = true;
                submitBtn.style.opacity = '0.7';
            }

            const payload = {
                name: (document.getElementById('name')?.value || '').trim(),
                phone: cleanedPhone,
                email,
                date: document.getElementById('date')?.value || '',
                time: document.getElementById('time')?.value || '05:00 PM',
                message: (document.getElementById('message')?.value || '').trim(),
                verifiedToken
            };

            try {
                const response = await fetch(`${backendUrl}/api/appointments`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify(payload)
                });

                const result = await response.json();

                if (response.ok && result.success) {
                    if (modal) {
                        modal.classList.add('active');
                    } else {
                        alert(`Thank you ${payload.name}! Your appointment request has been submitted.`);
                    }
                    appointmentForm.reset();
                    resetVerification();
                    showOtpMsg('');
                } else {
                    showOtpMsg(result.message || 'Failed to submit request. Please check your inputs.', 'error');
                }
            } catch (error) {
                console.error('Appointment submission error:', error);
                showOtpMsg('Server se connect nahi ho paya. Kripya thodi der baad dubara try karein.', 'error');
            } finally {
                if (submitBtn) {
                    submitBtn.innerText = originalText;
                    submitBtn.disabled = false;
                    submitBtn.style.opacity = '1';
                }
            }
        });
    }

    /* 2. MODAL INTERACTION LOGIC */
    if (closeModal && modal) {
        closeModal.addEventListener('click', () => {
            modal.classList.remove('active');
            window.location.href = 'index.html';
        });
    }

    if (modal) {
        window.addEventListener('click', (e) => {
            if (e.target === modal) {
                modal.classList.remove('active');
                window.location.href = 'index.html';
            }
        });
    }

    /* 3. SCROLL REVEAL ANIMATIONS */
    function revealElements() {
        const reveals = document.querySelectorAll('.reveal, .skill-card');
        const windowHeight = window.innerHeight;
        const revealPoint = 100;

        reveals.forEach(el => {
            const revealTop = el.getBoundingClientRect().top;
            if (revealTop < windowHeight - revealPoint) {
                el.classList.add('active');
            }
        });
    }

    window.addEventListener('scroll', revealElements, { passive: true });

    const dateInput = document.getElementById('date');
    if (dateInput) {
        const today = new Date().toISOString().split('T')[0];
        dateInput.setAttribute('min', today);
    }
});
