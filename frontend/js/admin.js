/* CLINICAL CORE ADMINISTRATIVE DASHBOARD CONTROLLER */
document.addEventListener('DOMContentLoaded', async () => {

    // 0. SECURITY FIRST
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

    // 1. ROBUST SECURITY GATEWAY
    const verifyAccess = async () => {
        try {
            const authResponse = await fetch(`${BACKEND_URL}/api/auth/check-role`, {
                credentials: 'include',
                headers: { 'Cache-Control': 'no-cache' }
            });

            if (!authResponse.ok) throw new Error("Unauthorized");

            const authData = await authResponse.json();

            if (authData.role !== 'doctor') {
                window.location.href = "auth.html";
                return false;
            }

            document.body.style.visibility = 'visible';
            return true;
        } catch (err) {
            console.warn("Security check failed:", err.message);
            window.location.href = "auth.html";
            return false;
        }
    };

    const isAuthorized = await verifyAccess();
    if (!isAuthorized) return;

    // 2. APPOINTMENT ENGINE
    const pendingListContainer = document.getElementById('pendingList');
    const historyListContainer = document.getElementById('historyList');

    const loadPendingAppointments = async () => {
        if (!pendingListContainer) return;

        try {
            const response = await fetch(`${BACKEND_URL}/api/admin/appointments`, {
                credentials: 'include'
            });

            if (!response.ok) throw new Error("Failed to fetch pending appointments");

            const data = await response.json();
            pendingListContainer.innerHTML = "";

            if (!data || data.length === 0) {
                pendingListContainer.innerHTML = `<tr><td colspan="4" style="text-align: center; color: var(--text-dim); padding: 25px;">No pending requests found.</td></tr>`;
                return;
            }

            data.forEach(patient => {
                const tr = document.createElement('tr');
                [patient.name, patient.problem, patient.requestedSlot].forEach((value) => {
                    const cell = document.createElement('td');
                    cell.textContent = value || '—';
                    tr.appendChild(cell);
                });

                const actions = document.createElement('td');
                actions.style.whiteSpace = 'nowrap';
                [['btn-accept', 'APPROVED', 'Accept'], ['btn-reject', 'REJECTED', 'Deny']].forEach(([className, action, label]) => {
                    const button = document.createElement('button');
                    button.className = className;
                    button.dataset.id = patient.id;
                    button.dataset.action = action;
                    button.dataset.patientName = patient.name;
                    button.textContent = label;
                    button.type = 'button';
                    actions.appendChild(button);
                });
                tr.appendChild(actions);
                pendingListContainer.appendChild(tr);
            });
        } catch (err) {
            console.error("Fetch Error:", err);
            pendingListContainer.innerHTML = `<tr><td colspan="4" style="text-align: center; color: #f87171;">Failed to load pending requests.</td></tr>`;
        }
    };

    const loadHistoryAppointments = async () => {
        if (!historyListContainer) return;

        try {
            const response = await fetch(`${BACKEND_URL}/api/admin/history`, {
                credentials: 'include'
            });

            if (!response.ok) return;

            const data = await response.json();
            if (!data || data.length === 0) return;

            historyListContainer.innerHTML = "";
            data.forEach(item => {
                const tr = document.createElement('tr');
                
                const dateCell = document.createElement('td');
                dateCell.textContent = item.requestedSlot || 'Recent';
                tr.appendChild(dateCell);

                const nameCell = document.createElement('td');
                nameCell.textContent = item.name || 'Anonymous';
                tr.appendChild(nameCell);

                const problemCell = document.createElement('td');
                const badgeColor = item.status === 'APPROVED' ? '#10b981' : '#f87171';
                problemCell.innerHTML = `<span style="color: ${badgeColor}; font-weight: 700; margin-right: 8px;">[${item.status}]</span> ${item.problem || 'Therapy'}`;
                tr.appendChild(problemCell);

                const rxCell = document.createElement('td');
                const btn = document.createElement('button');
                btn.className = 'btn-view rx-history-view-btn';
                btn.type = 'button';
                btn.textContent = 'View RX';
                btn.dataset.name = item.name || 'Patient';
                btn.dataset.phone = (item.phone || '').replace(/\D/g, '').slice(-10);
                btn.dataset.problem = item.problem || 'General Musculoskeletal Rehab';
                btn.dataset.slot = item.requestedSlot || '';
                btn.dataset.email = item.email || '';
                rxCell.appendChild(btn);
                tr.appendChild(rxCell);

                historyListContainer.appendChild(tr);
            });
        } catch (err) {
            console.warn("History fetch skipped:", err.message);
        }
    };

    // 3. EVENT DELEGATION FOR ACTIONS
    pendingListContainer?.addEventListener('click', async (e) => {
        const { action, id, patientName } = e.target.dataset;
        if (!action || !id) return;

        e.target.disabled = true;
        e.target.textContent = 'Saving...';

        try {
            const response = await fetch(`${BACKEND_URL}/api/appointments/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status: action }),
                credentials: 'include'
            });

            if (response.ok) {
                alert(`Appointment for ${patientName || 'patient'} has been ${action.toLowerCase()}!`);
                await loadPendingAppointments();
                await loadHistoryAppointments();
            } else {
                alert("Action could not be processed.");
            }
        } catch (err) {
            alert("Connection error.");
        }
    });

    // 4. SMART FEE CALCULATOR
    const problemType = document.getElementById('problemType');
    const suggestedFee = document.getElementById('suggestedFee');
    const sendFeeBtn = document.getElementById('sendFeeBtn');

    if (problemType && suggestedFee) {
        problemType.addEventListener('change', (e) => {
            suggestedFee.textContent = `₹${e.target.value}`;
        });
    }

    if (sendFeeBtn && suggestedFee) {
        sendFeeBtn.addEventListener('click', () => {
            alert(`Fee quotation of ${suggestedFee.textContent} has been generated and ready to send to the patient.`);
        });
    }

    // 5. PATIENT PRESCRIPTIONS & BILLING MANAGER (RX)
    const rxPatientsTableBody = document.getElementById('rxPatientsTableBody');
    const rxEditorForm = document.getElementById('rxEditorForm');
    const rxFormTitle = document.getElementById('rxFormTitle');
    const rxNewPatientBtn = document.getElementById('rxNewPatientBtn');
    const rxPhoneInput = document.getElementById('rxPhone');
    const rxNameInput = document.getElementById('rxName');
    const rxEmailInput = document.getElementById('rxEmail');
    const rxAgeInput = document.getElementById('rxAge');
    const rxGenderInput = document.getElementById('rxGender');
    const rxCheckupDateInput = document.getElementById('rxCheckupDate');
    const rxNextVisitInput = document.getElementById('rxNextVisit');
    const rxDiagnosisInput = document.getElementById('rxDiagnosis');
    const rxMedicinesContainer = document.getElementById('rxMedicinesContainer');
    const rxAddMedBtn = document.getElementById('rxAddMedBtn');
    const rxExercisesInput = document.getElementById('rxExercises');
    const rxPrecautionsInput = document.getElementById('rxPrecautions');
    const rxVisitTitleInput = document.getElementById('rxVisitTitle');
    const rxVisitNotesInput = document.getElementById('rxVisitNotes');
    const rxConsultFeeInput = document.getElementById('rxConsultFee');
    const rxTherapyFeeInput = document.getElementById('rxTherapyFee');
    const rxTotalAmountInput = document.getElementById('rxTotalAmount');
    const rxPaidAmountInput = document.getElementById('rxPaidAmount');
    const rxPaymentStatusInput = document.getElementById('rxPaymentStatus');
    const rxPaymentMethodInput = document.getElementById('rxPaymentMethod');
    const rxSaveBtn = document.getElementById('rxSaveBtn');
    const rxSaveMsg = document.getElementById('rxSaveMsg');

    const rxPreviewModal = document.getElementById('rxPreviewModal');
    const rxModalTitle = document.getElementById('rxModalTitle');
    const rxModalMeta = document.getElementById('rxModalMeta');
    const rxModalBody = document.getElementById('rxModalBody');
    const rxModalCloseBtn = document.getElementById('rxModalCloseBtn');
    const rxModalDoneBtn = document.getElementById('rxModalDoneBtn');
    const rxModalEditBtn = document.getElementById('rxModalEditBtn');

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
            <input type="text" class="med-notes" placeholder="Notes / Purpose" value="${escapeHtml(med.notes || '')}">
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

    const syncTotalsFromFees = () => {
        const cFee = Math.max(0, Number(rxConsultFeeInput?.value || 0));
        const tFee = Math.max(0, Number(rxTherapyFeeInput?.value || 0));
        const prevTotal = Number(rxTotalAmountInput?.value || 0);
        const nextTotal = cFee + tFee;
        if (rxTotalAmountInput) rxTotalAmountInput.value = String(nextTotal);
        if (rxPaidAmountInput && (Number(rxPaidAmountInput.value) === prevTotal || Number(rxPaidAmountInput.value) === 0)) {
            rxPaidAmountInput.value = String(nextTotal);
        }
    };

    rxConsultFeeInput?.addEventListener('input', syncTotalsFromFees);
    rxTherapyFeeInput?.addEventListener('input', syncTotalsFromFees);

    const resetRxForm = (prefill = {}) => {
        if (!rxEditorForm) return;
        rxEditorForm.reset();
        if (rxFormTitle) {
            rxFormTitle.textContent = prefill.phone
                ? `Edit Prescription: ${prefill.name || prefill.phone}`
                : 'Add / Update Patient Prescription (Rx)';
        }
        if (rxPhoneInput) rxPhoneInput.value = prefill.phone || '';
        if (rxNameInput) rxNameInput.value = prefill.name || '';
        if (rxEmailInput) rxEmailInput.value = prefill.email || '';
        if (rxAgeInput) rxAgeInput.value = prefill.age || 35;
        if (rxGenderInput) rxGenderInput.value = ['Female', 'Male', 'Other'].includes(prefill.gender) ? prefill.gender : 'Female';
        if (rxCheckupDateInput) rxCheckupDateInput.value = prefill.checkupDate || getTodayFormatted();
        if (rxNextVisitInput) rxNextVisitInput.value = prefill.nextVisit || 'After 7 days';
        if (rxDiagnosisInput) rxDiagnosisInput.value = prefill.diagnosis || '';

        if (rxMedicinesContainer) {
            rxMedicinesContainer.innerHTML = '';
            const meds = Array.isArray(prefill.medicines) && prefill.medicines.length > 0
                ? prefill.medicines
                : [{}];
            meds.forEach(addMedicineRow);
        }

        if (rxExercisesInput) {
            rxExercisesInput.value = Array.isArray(prefill.exercises) ? prefill.exercises.join('\n') : '';
        }
        if (rxPrecautionsInput) {
            rxPrecautionsInput.value = prefill.precautions || '';
        }
        if (rxVisitTitleInput) rxVisitTitleInput.value = '';
        if (rxVisitNotesInput) rxVisitNotesInput.value = '';

        const billing = prefill.billing || {};
        const cFee = billing.consultationFee ?? 800;
        const tFee = billing.therapySessions ?? 0;
        const totFee = billing.totalAmount ?? (cFee + tFee);
        const paidFee = billing.paidAmount ?? totFee;

        if (rxConsultFeeInput) rxConsultFeeInput.value = String(cFee);
        if (rxTherapyFeeInput) rxTherapyFeeInput.value = String(tFee);
        if (rxTotalAmountInput) rxTotalAmountInput.value = String(totFee);
        if (rxPaidAmountInput) rxPaidAmountInput.value = String(paidFee);
        if (rxPaymentStatusInput) rxPaymentStatusInput.value = billing.paymentStatus || 'PAID IN FULL';
        if (rxPaymentMethodInput) rxPaymentMethodInput.value = billing.paymentMethod || 'UPI / Google Pay';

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
            rxModalMeta.textContent = `Mobile: +91 ${patient.phone} | Check-up: ${patient.checkupDate || 'Recent'} | Next Visit: ${patient.nextVisit || 'As advised'}`;
        }

        const medsHtml = (patient.medicines || []).length > 0
            ? patient.medicines.map(m => `<li><strong>${escapeHtml(m.name)}</strong> — ${escapeHtml(m.dosage)} (${escapeHtml(m.duration)}) ${m.notes ? `• <em>${escapeHtml(m.notes)}</em>` : ''}</li>`).join('')
            : '<li style="color: #94a3b8;">No oral medications prescribed.</li>';

        const exHtml = (patient.exercises || []).length > 0
            ? patient.exercises.map(ex => `<li>${escapeHtml(ex)}</li>`).join('')
            : '<li style="color: #94a3b8;">No specific exercises added.</li>';

        const paidAmt = Number(patient.billing?.paidAmount ?? patient.billing?.totalAmount ?? 800).toLocaleString('en-IN');
        const payStatus = patient.billing?.paymentStatus || 'PAID IN FULL';

        if (rxModalBody) {
            rxModalBody.innerHTML = `
                <div class="rx-modal-block">
                    <h5>🩺 Clinical Diagnosis</h5>
                    <p>${escapeHtml(patient.diagnosis || 'Clinical Physiotherapy Evaluation')}</p>
                </div>
                <div class="rx-modal-block">
                    <h5>💊 Medicines &amp; Supplements</h5>
                    <ul style="padding-left: 18px; display: flex; flex-direction: column; gap: 6px;">${medsHtml}</ul>
                </div>
                <div class="rx-modal-block">
                    <h5>🏋️ Prescribed Exercises</h5>
                    <ul style="padding-left: 18px; display: flex; flex-direction: column; gap: 6px;">${exHtml}</ul>
                </div>
                <div class="rx-modal-block">
                    <h5>⚠️ Precautions &amp; Billing</h5>
                    <p style="margin-bottom: 8px;">${escapeHtml(patient.precautions || 'Follow prescribed posture guidelines.')}</p>
                    <p><strong style="color: #34d399;">Paid Amount: ₹${paidAmt}</strong> (${escapeHtml(payStatus)} • ${escapeHtml(patient.billing?.paymentMethod || 'UPI')})</p>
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
                const medCount = p.medicines?.length || 0;
                const exCount = p.exercises?.length || 0;
                const paidAmt = Number(p.billing?.paidAmount ?? p.billing?.totalAmount ?? 0).toLocaleString('en-IN');
                return `
                    <tr>
                        <td><strong>${escapeHtml(p.name)}</strong><br><span style="font-size:0.75rem; color:#94a3b8;">${escapeHtml(p.id)}</span></td>
                        <td>+91 ${escapeHtml(p.phone)}</td>
                        <td>${escapeHtml(p.checkupDate || 'Recent')}</td>
                        <td>${escapeHtml(p.diagnosis || 'Therapy')}<br><span style="font-size:0.75rem; color:#2dd4bf;">${medCount} Meds • ${exCount} Exercises</span></td>
                        <td><span class="rx-paid-pill">₹${paidAmt} • ${escapeHtml(p.billing?.paymentStatus || 'PAID')}</span></td>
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
        rxPhoneInput?.focus();
    });

    rxEditorForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const phone = (rxPhoneInput?.value || '').replace(/\D/g, '').slice(-10);
        const name = (rxNameInput?.value || '').trim();

        if (phone.length !== 10) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = 'Kripya sahi 10-digit mobile number daalein.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
            rxPhoneInput?.focus();
            return;
        }
        if (!name) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = 'Patient ka naam zaroori hai.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
            rxNameInput?.focus();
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

        const exercises = (rxExercisesInput?.value || '')
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(Boolean);

        const consultFee = Math.max(0, Number(rxConsultFeeInput?.value || 0));
        const therapySessions = Math.max(0, Number(rxTherapyFeeInput?.value || 0));
        const totalAmount = Math.max(0, Number(rxTotalAmountInput?.value || (consultFee + therapySessions)));
        const paidAmount = Math.max(0, Number(rxPaidAmountInput?.value || 0));

        const payload = {
            phone,
            name,
            email: (rxEmailInput?.value || '').trim(),
            age: Number(rxAgeInput?.value || 35),
            gender: rxGenderInput?.value || 'General',
            checkupDate: (rxCheckupDateInput?.value || '').trim() || getTodayFormatted(),
            nextVisit: (rxNextVisitInput?.value || '').trim() || 'As advised',
            diagnosis: (rxDiagnosisInput?.value || '').trim(),
            medicines,
            exercises,
            precautions: (rxPrecautionsInput?.value || '').trim(),
            newVisitTitle: (rxVisitTitleInput?.value || '').trim(),
            newVisitNotes: (rxVisitNotesInput?.value || '').trim(),
            billing: {
                consultationFee: consultFee,
                therapySessions,
                totalAmount,
                paidAmount,
                paymentStatus: rxPaymentStatusInput?.value || 'PAID IN FULL',
                paymentDate: (rxCheckupDateInput?.value || '').trim() || getTodayFormatted(),
                paymentMethod: rxPaymentMethodInput?.value || 'UPI / Google Pay'
            }
        };

        if (rxSaveBtn) {
            rxSaveBtn.disabled = true;
            rxSaveBtn.textContent = '⏳ Saving Prescription...';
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
                rxSaveMsg.textContent = `✅ ${data.patient.name} (+91 ${data.patient.phone}) ka prescription & payment save ho gaya! Ab Patient Portal par dikhega.`;
                rxSaveMsg.className = 'rx-save-msg success';
            }
            if (rxVisitTitleInput) rxVisitTitleInput.value = '';
            if (rxVisitNotesInput) rxVisitNotesInput.value = '';
            await loadAdminPatients();
        } catch (err) {
            if (rxSaveMsg) {
                rxSaveMsg.textContent = err.message || 'Save karne me error aaya.';
                rxSaveMsg.className = 'rx-save-msg error';
            }
        } finally {
            if (rxSaveBtn) {
                rxSaveBtn.disabled = false;
                rxSaveBtn.textContent = '💾 Save Prescription & Publish to Patient Portal';
            }
        }
    });

    // History View RX click handler
    document.addEventListener('click', (e) => {
        const histBtn = e.target.closest('.rx-history-view-btn');
        if (!histBtn) return;

        const phone = histBtn.dataset.phone || '';
        const name = histBtn.dataset.name || 'Patient';
        const problem = histBtn.dataset.problem || 'Clinical Physiotherapy Rehab';
        const slot = histBtn.dataset.slot || getTodayFormatted();
        const email = histBtn.dataset.email || '';

        const matched = allPatientsCache.find(p =>
            (phone && p.phone === phone) ||
            (name && p.name.toLowerCase() === name.toLowerCase())
        );

        if (matched) {
            openRxModal(matched);
        } else {
            resetRxForm({
                phone,
                name,
                email,
                diagnosis: problem,
                checkupDate: slot
            });
            rxEditorForm?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            if (rxSaveMsg) {
                rxSaveMsg.textContent = `Is patient (${name}) ke liye abhi prescription form khol diya gaya hai — medicines aur paid amount bhar kar save karein.`;
                rxSaveMsg.className = 'rx-save-msg success';
            }
        }
    });

    resetRxForm();

    // 6. CLINIC PHOTOS MANAGEMENT
    const adminPhotosGrid = document.getElementById('adminPhotosGrid');
    const toggleUploadBoxBtn = document.getElementById('toggleUploadBoxBtn');
    const adminUploadBox = document.getElementById('adminUploadBox');
    const admCancelUploadBtn = document.getElementById('admCancelUploadBtn');
    const adminPhotoForm = document.getElementById('adminPhotoForm');
    const admPhotoFile = document.getElementById('admPhotoFile');
    const admPhotoPreviewWrap = document.getElementById('admPhotoPreviewWrap');
    const admPhotoPreview = document.getElementById('admPhotoPreview');
    const admPhotoFeedback = document.getElementById('admPhotoFeedback');
    const admSubmitPhotoBtn = document.getElementById('admSubmitPhotoBtn');

    let admBase64Image = null;

    toggleUploadBoxBtn?.addEventListener('click', () => {
        if (adminUploadBox) {
            adminUploadBox.style.display = adminUploadBox.style.display === 'none' ? 'block' : 'none';
        }
    });

    admCancelUploadBtn?.addEventListener('click', () => {
        if (adminUploadBox) adminUploadBox.style.display = 'none';
    });

    admPhotoFile?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (evt) => {
            admBase64Image = evt.target.result;
            if (admPhotoPreview) admPhotoPreview.src = admBase64Image;
            if (admPhotoPreviewWrap) admPhotoPreviewWrap.style.display = 'block';
        };
        reader.readAsDataURL(file);
    });

    const loadAdminPhotos = async () => {
        if (!adminPhotosGrid) return;
        try {
            const res = await fetch(`${BACKEND_URL}/api/photos`);
            if (!res.ok) throw new Error("Failed to load photos");
            const photos = await res.json();

            if (!photos || photos.length === 0) {
                adminPhotosGrid.innerHTML = '<p style="color: var(--text-dim); grid-column: 1 / -1;">No photos uploaded yet.</p>';
                return;
            }

            adminPhotosGrid.innerHTML = photos.map(item => `
                <div style="background: rgba(11, 17, 32, 0.8); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column;">
                    <img src="${item.imageUrl}" alt="${item.title}" style="width: 100%; height: 130px; object-fit: cover;" onerror="this.src='https://images.unsplash.com/photo-1576091160399-112ba8d25d1d?auto=format&fit=crop&w=600&q=80'">
                    <div style="padding: 12px; flex-grow: 1; display: flex; flex-direction: column; justify-content: space-between;">
                        <div>
                            <span style="font-size: 0.72rem; color: #2dd4bf; font-weight: 700;">${item.category || 'Facility'}</span>
                            <h4 style="font-size: 0.95rem; margin: 4px 0 6px; color: #fff;">${item.title}</h4>
                            <p style="font-size: 0.8rem; color: var(--text-dim); line-height: 1.4;">${item.caption}</p>
                        </div>
                        <div style="margin-top: 10px; font-size: 0.75rem; color: #64748b;">📅 ${item.date || 'Recent'}</div>
                    </div>
                </div>
            `).join('');
        } catch (err) {
            console.error("Admin photos load failed:", err);
            adminPhotosGrid.innerHTML = '<p style="color: #f87171;">Unable to load photos.</p>';
        }
    };

    adminPhotoForm?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const title = document.getElementById('admPhotoTitle')?.value.trim();
        const category = document.getElementById('admPhotoCategory')?.value;
        const caption = document.getElementById('admPhotoCaption')?.value.trim();

        if (!title || !caption || !admBase64Image) {
            if (admPhotoFeedback) {
                admPhotoFeedback.style.color = '#f87171';
                admPhotoFeedback.textContent = 'Please fill all fields and select a photo.';
            }
            return;
        }

        if (admSubmitPhotoBtn) {
            admSubmitPhotoBtn.disabled = true;
            admSubmitPhotoBtn.textContent = 'Publishing...';
        }

        try {
            const res = await fetch(`${BACKEND_URL}/api/photos`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title,
                    category,
                    caption,
                    imageUrl: admBase64Image,
                    uploadedBy: 'Dr. Subhajit Mukherjee (Roy PhysioCare)'
                })
            });

            const result = await res.json();
            if (res.ok && result.success) {
                if (admPhotoFeedback) {
                    admPhotoFeedback.style.color = '#34d399';
                    admPhotoFeedback.textContent = 'Photo published successfully!';
                }
                adminPhotoForm.reset();
                admBase64Image = null;
                if (admPhotoPreviewWrap) admPhotoPreviewWrap.style.display = 'none';
                loadAdminPhotos();
                setTimeout(() => {
                    if (adminUploadBox) adminUploadBox.style.display = 'none';
                    if (admPhotoFeedback) admPhotoFeedback.textContent = '';
                }, 1000);
            } else {
                if (admPhotoFeedback) {
                    admPhotoFeedback.style.color = '#f87171';
                    admPhotoFeedback.textContent = result.message || 'Failed to upload photo.';
                }
            }
        } catch (err) {
            console.error("Upload error:", err);
            if (admPhotoFeedback) {
                admPhotoFeedback.style.color = '#f87171';
                admPhotoFeedback.textContent = 'Server error during upload.';
            }
        } finally {
            if (admSubmitPhotoBtn) {
                admSubmitPhotoBtn.disabled = false;
                admSubmitPhotoBtn.textContent = 'Publish to Website';
            }
        }
    });

    // 7. SECURE SIGNOUT
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) {
        logoutBtn.addEventListener('click', async () => {
            try {
                await fetch(`${BACKEND_URL}/api/auth/logout`, {
                    method: 'POST',
                    credentials: 'include'
                });
            } catch (err) {
                console.warn('Logout fetch failed:', err);
            }
            window.location.href = 'auth.html';
        });
    }

    // Initial data load
    loadPendingAppointments();
    loadHistoryAppointments();
    loadAdminPatients();
    loadAdminPhotos();
});
