/* DEDICATED ADMIN PATIENT PRESCRIPTIONS CONTROLLER */
document.addEventListener('DOMContentLoaded', async () => {
    document.body.style.visibility = 'hidden';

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
    const BACKEND_URL = getBackendUrl();

    const verifyAccess = async () => {
        try {
            const authResponse = await fetch(`${BACKEND_URL}/api/auth/check-role`, {
                credentials: 'include',
                headers: { 'Cache-Control': 'no-cache' }
            });
            if (!authResponse.ok) throw new Error('Unauthorized');
            const authData = await authResponse.json();
            if (authData.role !== 'doctor') {
                window.location.href = 'auth.html';
                return false;
            }
            document.body.style.visibility = 'visible';
            return true;
        } catch {
            window.location.href = 'auth.html';
            return false;
        }
    };

    const isAuthorized = await verifyAccess();
    if (!isAuthorized) return;

    const rxPatientsTableBody = document.getElementById('rxPatientsTableBody');
    const rxEditorForm = document.getElementById('rxEditorForm');
    const rxFormTitle = document.getElementById('rxFormTitle');
    const rxNewPatientBtn = document.getElementById('rxNewPatientBtn');
    const rxPhoneInput = document.getElementById('rxPhone');
    const rxNameInput = document.getElementById('rxName');
    const rxEmailInput = document.getElementById('rxEmail');
    const rxCheckupDateInput = document.getElementById('rxCheckupDate');
    const rxPaidAmountInput = document.getElementById('rxPaidAmount');
    const rxMedicinesContainer = document.getElementById('rxMedicinesContainer');
    const rxAddMedBtn = document.getElementById('rxAddMedBtn');
    const rxSaveBtn = document.getElementById('rxSaveBtn');
    const rxSaveMsg = document.getElementById('rxSaveMsg');

    const rxPreviewModal = document.getElementById('rxPreviewModal');
    const rxModalTitle = document.getElementById('rxModalTitle');
    const rxModalMeta = document.getElementById('rxModalMeta');
    const rxModalBody = document.getElementById('rxModalBody');
    const rxModalCloseBtn = document.getElementById('rxModalCloseBtn');
    const rxModalDoneBtn = document.getElementById('rxModalDoneBtn');
    const rxModalEditBtn = document.getElementById('rxModalEditBtn');
    const logoutBtn = document.getElementById('logoutBtn');

    let allPatientsCache = [];
    let modalActivePatient = null;

    const escapeHtml = (str) => String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    const getTodayFormatted = () => new Date().toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric'
    });

    const addMedicineRow = (med = {}) => {
        if (!rxMedicinesContainer) return;
        const row = document.createElement('div');
        row.className = 'rx-med-row';
        row.innerHTML = `
            <input type="text" class="med-name" placeholder="Medicine name (e.g. Pregabalin 75mg)" value="${escapeHtml(med.name || '')}">
            <input type="text" class="med-dosage" placeholder="Dosage (e.g. 1 Cap at night)" value="${escapeHtml(med.dosage || '')}">
            <input type="text" class="med-duration" placeholder="Duration (15 Days)" value="${escapeHtml(med.duration || '')}">
            <input type="text" class="med-notes" placeholder="Notes / Instructions" value="${escapeHtml(med.notes || '')}">
            <button type="button" class="rx-remove-med-btn" title="Remove medicine" aria-label="Remove medicine">✕</button>
        `;
        row.querySelector('.rx-remove-med-btn')?.addEventListener('click', () => {
            row.remove();
            if (rxMedicinesContainer.children.length === 0) {
                addMedicineRow();
            }
        });
        rxMedicinesContainer.appendChild(row);
    };

    const resetRxForm = (prefill = {}) => {
        if (!rxEditorForm) return;
        rxEditorForm.reset();
        if (rxFormTitle) {
            rxFormTitle.textContent = prefill.phone
                ? `Edit Prescription: ${prefill.name || prefill.phone}`
                : 'Add / Update Patient Prescription (Rx)';
        }
        if (rxNameInput) rxNameInput.value = prefill.name || '';
        if (rxPhoneInput) rxPhoneInput.value = prefill.phone || '';
        if (rxEmailInput) rxEmailInput.value = prefill.email || '';
        if (rxCheckupDateInput) rxCheckupDateInput.value = prefill.checkupDate || getTodayFormatted();
        if (rxPaidAmountInput) {
            const paid = prefill.billing?.paidAmount ?? prefill.billing?.totalAmount ?? prefill.paidAmount ?? 800;
            rxPaidAmountInput.value = String(paid);
        }

        if (rxMedicinesContainer) {
            rxMedicinesContainer.innerHTML = '';
            const meds = Array.isArray(prefill.medicines) && prefill.medicines.length > 0
                ? prefill.medicines
                : [{}];
            meds.forEach(addMedicineRow);
        }

        if (rxSaveMsg) {
            rxSaveMsg.textContent = '';
            rxSaveMsg.className = 'rx-save-msg';
        }
    };

    const openRxModal = (patient) => {
        if (!rxPreviewModal || !patient) return;
        modalActivePatient = patient;
        if (rxModalTitle) rxModalTitle.textContent = `Prescription: ${patient.name || 'Patient'}`;
        if (rxModalMeta) {
            rxModalMeta.textContent = `Mobile: +91 ${patient.phone}${patient.email ? ` | Email: ${patient.email}` : ''} | Check-up Date: ${patient.checkupDate || 'Recent'}`;
        }

        const medsHtml = (patient.medicines || []).length > 0
            ? patient.medicines.map(m => `<li><strong>${escapeHtml(m.name)}</strong> — ${escapeHtml(m.dosage)} (${escapeHtml(m.duration)})${m.notes ? ` • <em>${escapeHtml(m.notes)}</em>` : ''}</li>`).join('')
            : '<li style="color: #94a3b8;">No oral medications prescribed.</li>';

        const paidAmt = Number(patient.billing?.paidAmount ?? patient.billing?.totalAmount ?? 800).toLocaleString('en-IN');

        if (rxModalBody) {
            rxModalBody.innerHTML = `
                <div class="rx-modal-block">
                    <h5>💊 Prescribed Medicines</h5>
                    <ul style="padding-left: 18px; display: flex; flex-direction: column; gap: 6px;">${medsHtml}</ul>
                </div>
                <div class="rx-modal-block">
                    <h5>💳 Paid Amount &amp; Check-up</h5>
                    <p>Check-up Date: <strong>${escapeHtml(patient.checkupDate || 'Recent')}</strong></p>
                    <p style="margin-top: 6px;">Paid Amount: <strong style="color: #34d399;">₹${paidAmt}</strong></p>
                </div>
            `;
        }
        rxPreviewModal.hidden = false;
    };

    const closeRxModal = () => {
        if (rxPreviewModal) rxPreviewModal.hidden = true;
    };

    rxModalCloseBtn?.addEventListener('click', closeRxModal);
    rxModalDoneBtn?.addEventListener('click', closeRxModal);
    rxPreviewModal?.addEventListener('click', (e) => {
        if (e.target === rxPreviewModal) closeRxModal();
    });
    rxModalEditBtn?.addEventListener('click', () => {
        if (modalActivePatient) {
            resetRxForm(modalActivePatient);
            closeRxModal();
            rxEditorForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    });

    const loadAdminPatients = async () => {
        if (!rxPatientsTableBody) return;
        try {
            const res = await fetch(`${BACKEND_URL}/api/admin/patients`, {
                credentials: 'include'
            });
            if (!res.ok) throw new Error('Failed to load patient prescriptions');
            const list = await res.json();
            allPatientsCache = Array.isArray(list) ? list : [];

            if (allPatientsCache.length === 0) {
                rxPatientsTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-dim);">No patient prescriptions yet. Add one below.</td></tr>`;
                return;
            }

            rxPatientsTableBody.innerHTML = allPatientsCache.map((p, idx) => {
                const meds = p.medicines || [];
                const medPreview = meds.length > 0
                    ? `${escapeHtml(meds[0].name)}${meds.length > 1 ? ` +${meds.length - 1} more` : ''}`
                    : 'No medicines';
                const paidAmt = Number(p.billing?.paidAmount ?? p.billing?.totalAmount ?? 0).toLocaleString('en-IN');
                return `
                    <tr>
                        <td><strong>${escapeHtml(p.name)}</strong>${p.email ? `<br><span style="font-size:0.78rem; color:#94a3b8;">${escapeHtml(p.email)}</span>` : ''}</td>
                        <td>+91 ${escapeHtml(p.phone)}</td>
                        <td>${escapeHtml(p.checkupDate || 'Recent')}</td>
                        <td>${medPreview}</td>
                        <td><span class="rx-paid-pill">₹${paidAmt}</span></td>
                        <td style="white-space: nowrap;">
                            <button type="button" class="btn-view rx-table-view-btn" data-idx="${idx}" style="margin-right: 6px;">👁️ View</button>
                            <button type="button" class="btn-accept rx-table-edit-btn" data-idx="${idx}" style="margin-right: 0;">✏️ Edit Rx</button>
                        </td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            console.error('Patient prescriptions fetch error:', err);
            rxPatientsTableBody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: #f87171;">Unable to load patient prescriptions.</td></tr>`;
        }
    };

    rxPatientsTableBody?.addEventListener('click', (e) => {
        const viewBtn = e.target.closest('.rx-table-view-btn');
        if (viewBtn) {
            const patient = allPatientsCache[Number(viewBtn.dataset.idx)];
            if (patient) openRxModal(patient);
            return;
        }
        const editBtn = e.target.closest('.rx-table-edit-btn');
        if (editBtn) {
            const patient = allPatientsCache[Number(editBtn.dataset.idx)];
            if (patient) {
                resetRxForm(patient);
                rxEditorForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        }
    });

    rxAddMedBtn?.addEventListener('click', () => addMedicineRow());
    rxNewPatientBtn?.addEventListener('click', () => {
        resetRxForm();
        rxEditorForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        rxNameInput?.focus();
    });

    rxEditorForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const phone = (rxPhoneInput?.value || '').replace(/\D/g, '').slice(-10);
        const name = (rxNameInput?.value || '').trim();
        const email = (rxEmailInput?.value || '').trim().toLowerCase();
        const checkupDate = (rxCheckupDateInput?.value || '').trim() || getTodayFormatted();
        const paidAmount = Math.max(0, Number(rxPaidAmountInput?.value || 0));

        if (!name) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = 'Patient ka naam zaroori hai.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
            rxNameInput?.focus();
            return;
        }
        if (phone.length !== 10) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = 'Kripya sahi 10-digit mobile number daalein.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
            rxPhoneInput?.focus();
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = 'Patient ka sahi Email ID daalein (OTP login ke liye zaroori hai).';
                rxSaveMsg.className = 'rx-save-msg error';
            }
            rxEmailInput?.focus();
            return;
        }

        const medicines = Array.from(rxMedicinesContainer?.querySelectorAll('.rx-med-row') || [])
            .map(row => ({
                name: row.querySelector('.med-name')?.value.trim() || '',
                dosage: row.querySelector('.med-dosage')?.value.trim() || '',
                duration: row.querySelector('.med-duration')?.value.trim() || '',
                notes: row.querySelector('.med-notes')?.value.trim() || ''
            }))
            .filter(m => m.name);

        const payload = {
            name,
            phone,
            email,
            checkupDate,
            medicines,
            paidAmount,
            billing: {
                consultationFee: paidAmount,
                therapySessions: 0,
                totalAmount: paidAmount,
                paidAmount,
                paymentStatus: 'PAID IN FULL',
                paymentDate: checkupDate
            }
        };

        if (rxSaveBtn) {
            rxSaveBtn.disabled = true;
            rxSaveBtn.textContent = '⏳ Saving...';
        }
        if (rxSaveMsg) {
            rxSaveMsg.textContent = '';
            rxSaveMsg.className = 'rx-save-msg';
        }

        try {
            const res = await fetch(`${BACKEND_URL}/api/admin/patients`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.message || 'Unable to save prescription.');
            }
            if (rxSaveMsg) {
                rxSaveMsg.textContent = `✅ ${data.patient.name} (+91 ${data.patient.phone}) ka prescription save ho gaya! Ab Patient Portal par dikhega.`;
                rxSaveMsg.className = 'rx-save-msg success';
            }
            await loadAdminPatients();
        } catch (err) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = err.message || 'Save karne me error aaya.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
        } finally {
            if (rxSaveBtn) {
                rxSaveBtn.disabled = false;
                rxSaveBtn.textContent = '💾 Save Prescription';
            }
        }
    });

    logoutBtn?.addEventListener('click', async () => {
        try {
            await fetch(`${BACKEND_URL}/api/auth/logout`, {
                method: 'POST',
                credentials: 'include'
            });
        } catch {}
        window.location.href = 'auth.html';
    });

    await loadAdminPatients();

    const params = new URLSearchParams(window.location.search);
    const qPhone = (params.get('phone') || '').replace(/\D/g, '').slice(-10);
    const qName = params.get('name') || '';
    const qEmail = params.get('email') || '';
    const qDate = params.get('date') || '';

    if (qPhone || qName || qEmail) {
        const matched = allPatientsCache.find(p =>
            (qEmail && (p.email || '').toLowerCase() === qEmail.toLowerCase()) ||
            (qPhone && p.phone === qPhone) ||
            (qName && p.name.toLowerCase() === qName.toLowerCase())
        );
        if (matched) {
            resetRxForm(matched);
        } else {
            resetRxForm({
                phone: qPhone,
                name: qName,
                email: qEmail,
                checkupDate: qDate || getTodayFormatted()
            });
        }
        rxEditorForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
        resetRxForm();
    }
});
